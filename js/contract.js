/* TaxiLedger Driver Portal — Contract Read/Acknowledge Layer & Formatters */

import { BrowserProvider, Contract } from 'ethers';
import {
  ASSOCIATION_CONFIG,
  DEMO_CONTRIBUTIONS,
  DEMO_DRIVERS,
  FUJI_CHAIN,
  TAXI_LEDGER_ABI,
} from './config.js';
import {
  getReadOnlyContract,
  isLiveContractConfigured,
  loadMemberContributionRows,
  loadRecentAssociationContributions,
} from './chain-read.js';
import { lookupMemberCode, mapContributionRow } from './encoding.js';
import { getEthereumProvider, getWalletState, hasInjectedWallet } from './wallet.js';

export { isLiveContractConfigured };

const ACK_STORAGE_KEY = 'taxiledger_demo_acks_v1';
const LIVE_ACK_STORAGE_KEY = 'taxiledger_live_acks_v1';

function getStoredAcks(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLiveAck(id) {
  try {
    const current = getStoredAcks(LIVE_ACK_STORAGE_KEY);
    current[String(id)] = true;
    window.localStorage.setItem(LIVE_ACK_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

function saveDemoAck(id) {
  try {
    const current = getStoredAcks(ACK_STORAGE_KEY);
    current[String(id)] = true;
    window.localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

function applyAckFlags(items, live = false) {
  const demoAcks = getStoredAcks(ACK_STORAGE_KEY);
  const liveAcks = getStoredAcks(LIVE_ACK_STORAGE_KEY);
  return items.map((item) => ({
    ...item,
    acknowledged: Boolean(
      item.acknowledged || demoAcks[String(item.id)] || (live && liveAcks[String(item.id)])
    ),
  }));
}

function getDemoDriverByWallet(address) {
  if (!address) return null;
  const lower = address.toLowerCase();
  return DEMO_DRIVERS.find((d) => d.wallet.toLowerCase() === lower) || null;
}

function hydrateDemoContributions() {
  return applyAckFlags(DEMO_CONTRIBUTIONS);
}

export async function fetchDriverProfile() {
  const walletState = getWalletState();
  if (!walletState.connectedAddress || walletState.mode === 'disconnected') {
    return { connected: false, driver: null, source: 'none', wallet: null };
  }

  if (isLiveContractConfigured() && walletState.mode === 'injected') {
    try {
      const contract = getReadOnlyContract();
      const memberRef = await contract.getMemberRefByWallet(walletState.connectedAddress);
      const member = await contract.members(memberRef);
      if (member && member.exists) {
        const code = lookupMemberCode(memberRef);
        return {
          connected: true,
          source: 'fuji-contract',
          wallet: member.wallet,
          driver: {
            code,
            memberRef,
            wallet: member.wallet,
            registeredAt: Number(member.registeredAt),
            active: Boolean(member.active),
            routeLabel: 'On-chain registered member',
          },
        };
      }
    } catch {
      // wallet not linked to a member
    }
    return { connected: true, source: 'fuji-contract', driver: null, wallet: walletState.connectedAddress };
  }

  const demoDriver =
    (walletState.selectedDemoCode &&
      DEMO_DRIVERS.find((d) => d.code === walletState.selectedDemoCode)) ||
    getDemoDriverByWallet(walletState.connectedAddress);

  return {
    connected: true,
    source: 'demo-ledger',
    wallet: walletState.connectedAddress,
    driver: demoDriver,
  };
}

export async function fetchDriverContributions() {
  const profile = await fetchDriverProfile();
  if (!profile.connected || !profile.driver) {
    return { profile, contributions: [] };
  }

  if (isLiveContractConfigured() && profile.source === 'fuji-contract') {
    const contract = getReadOnlyContract();
    const items = await loadMemberContributionRows(
      contract,
      profile.driver.memberRef,
      profile.driver.code
    );
    return { profile, contributions: applyAckFlags(items, true) };
  }

  const mine = hydrateDemoContributions()
    .filter((item) => item.memberCode === profile.driver.code)
    .sort((a, b) => b.recordedAt - a.recordedAt || b.id - a.id);

  return { profile, contributions: mine };
}

export async function fetchContributionById(id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return { profile: await fetchDriverProfile(), record: null, chain: [] };
  }

  const profile = await fetchDriverProfile();
  let pool = [];
  let match = null;

  if (isLiveContractConfigured()) {
    try {
      const contract = getReadOnlyContract();
      const c = await contract.getContribution(numericId);
      const row = mapContributionRow(c, lookupMemberCode(c.memberRef));
      pool = [row];

      const memberRows =
        profile.driver && profile.source === 'fuji-contract'
          ? await loadMemberContributionRows(contract, profile.driver.memberRef, profile.driver.code)
          : (await loadRecentAssociationContributions(contract, 50)).items;

      pool = memberRows.some((r) => r.id === numericId) ? memberRows : await expandPoolForChain(contract, numericId, memberRows);
      match = pool.find((c) => c.id === numericId) || applyAckFlags([row], true)[0];
      if (match) {
        const chain = buildAuditChain(applyAckFlags(pool, profile.source === 'fuji-contract'), numericId);
        return { profile, record: match, chain };
      }
    } catch {
      // fall through to demo
    }
  }

  const { contributions } = await fetchDriverContributions();
  const allDemo = hydrateDemoContributions();
  match =
    contributions.find((c) => c.id === numericId) ||
    allDemo.find((c) => c.id === numericId) ||
    null;

  if (!match) {
    return { profile, record: null, chain: [] };
  }

  pool =
    contributions.length > 0 && contributions.some((c) => c.id === numericId)
      ? contributions
      : allDemo;

  const chain = buildAuditChain(pool, numericId);
  return { profile, record: match, chain };
}

async function expandPoolForChain(contract, numericId, basePool) {
  try {
    const target = await contract.getContribution(numericId);
    const rootId = Number(target.relatedId) > 0 ? Number(target.relatedId) : numericId;
    const ids = new Set(basePool.map((r) => r.id));
    for (let id = 1; id < Number(await contract.nextContributionId()); id += 1) {
      if (ids.has(id)) continue;
      const c = await contract.getContribution(id);
      if (Number(c.id) === rootId || Number(c.relatedId) === rootId) {
        basePool.push(mapContributionRow(c, lookupMemberCode(c.memberRef)));
        ids.add(id);
      }
    }
  } catch {
    return basePool;
  }
  return basePool;
}

export async function fetchAssociationTransparency() {
  if (isLiveContractConfigured()) {
    const contract = getReadOnlyContract();
    const { stats, items } = await loadRecentAssociationContributions(contract, 30);
    const memberRegistered = Number(stats.membersRegistered ?? stats[0] ?? 0);
    const totalActiveCents = Number(stats.activeTotalCents ?? stats[1] ?? stats.totalActiveCents ?? 0);
    const totalRecords = items.length;

    let activeCount = 0;
    let reversedCount = 0;
    for (const row of items) {
      if (row.status === 'Active' && row.kind !== 'Reversal') activeCount += 1;
      if (row.status === 'Reversed' && row.kind === 'Contribution') reversedCount += 1;
    }

    const byCode = new Map();
    for (const row of items) {
      const code = row.memberCode;
      if (!byCode.has(code)) {
        byCode.set(code, { code, memberRef: row.memberRef, active: true, activeTotalCents: 0, activeEntries: 0, reversedEntries: 0 });
      }
      const bucket = byCode.get(code);
      if (row.status === 'Active' && row.kind !== 'Reversal') {
        bucket.activeTotalCents += row.amountCents;
        bucket.activeEntries += 1;
      } else if (row.status === 'Reversed' && row.kind === 'Contribution') {
        bucket.reversedEntries += 1;
      }
    }

    return {
      stats: {
        memberCount: memberRegistered,
        totalActiveCents,
        activeCount,
        reversedCount,
        totalRecords,
      },
      memberSummaries: Array.from(byCode.values()),
      recentRecords: items,
      source: 'fuji-contract',
    };
  }

  const all = hydrateDemoContributions().sort((a, b) => b.recordedAt - a.recordedAt || b.id - a.id);

  let totalActiveCents = 0;
  let activeCount = 0;
  let reversedCount = 0;

  for (const row of all) {
    if (row.status === 'Active' && row.kind !== 'Reversal') {
      totalActiveCents += row.amountCents;
      activeCount += 1;
    } else if (row.status === 'Reversed' && row.kind === 'Contribution') {
      reversedCount += 1;
    }
  }

  const memberSummaries = DEMO_DRIVERS.map((driver) => {
    const rows = all.filter((r) => r.memberCode === driver.code);
    const activeTotal = rows
      .filter((r) => r.status === 'Active' && r.kind !== 'Reversal')
      .reduce((sum, r) => sum + r.amountCents, 0);
    const activeEntries = rows.filter((r) => r.status === 'Active' && r.kind !== 'Reversal').length;
    const reversedEntries = rows.filter((r) => r.status === 'Reversed' && r.kind === 'Contribution').length;

    return {
      code: driver.code,
      memberRef: driver.memberRef,
      active: driver.active,
      activeTotalCents: activeTotal,
      activeEntries,
      reversedEntries,
    };
  });

  return {
    stats: {
      memberCount: DEMO_DRIVERS.length,
      totalActiveCents,
      activeCount,
      reversedCount,
      totalRecords: all.length,
    },
    memberSummaries,
    recentRecords: all,
    source: 'demo-ledger',
  };
}

export async function acknowledgeContributionRecord(id) {
  const walletState = getWalletState();
  if (!walletState.connectedAddress) {
    throw new Error('Connect your driver wallet before acknowledging a record.');
  }

  if (isLiveContractConfigured() && walletState.mode === 'injected' && hasInjectedWallet()) {
    const provider = new BrowserProvider(getEthereumProvider());
    const signer = await provider.getSigner();
    const contract = new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, signer);
    const tx = await contract.acknowledgeContribution(Number(id));
    const receipt = await tx.wait();
    saveLiveAck(id);
    return { txHash: receipt.hash, mode: 'fuji-contract' };
  }

  saveDemoAck(id);
  return { txHash: null, mode: 'demo-ledger' };
}

export function buildAuditChain(records, targetId) {
  const target = records.find((r) => r.id === Number(targetId));
  if (!target) return [];

  const rootId = target.relatedId && target.relatedId !== 0 ? target.relatedId : target.id;
  const related = records.filter((r) => r.id === rootId || r.relatedId === rootId);

  const kindOrder = { Contribution: 1, Reversal: 2, Correction: 3 };
  return related.sort((a, b) => {
    if (a.recordedAt !== b.recordedAt) return a.recordedAt - b.recordedAt;
    return (kindOrder[a.kind] || 9) - (kindOrder[b.kind] || 9);
  });
}

export function computeDriverStats(contributions) {
  let totalRecordedCents = 0;
  let activeTotalCents = 0;
  let reversedTotalCents = 0;
  let activeCount = 0;
  let reversedCount = 0;
  let acknowledgedCount = 0;

  const byCategory = {
    Monthly: { count: 0, cents: 0 },
    Membership: { count: 0, cents: 0 },
    Maintenance: { count: 0, cents: 0 },
    Other: { count: 0, cents: 0 },
  };

  for (const item of contributions) {
    if (item.kind !== 'Reversal') {
      totalRecordedCents += item.amountCents;
    }

    if (item.status === 'Active' && item.kind !== 'Reversal') {
      activeTotalCents += item.amountCents;
      activeCount += 1;
      if (item.acknowledged) acknowledgedCount += 1;
      const bucket = byCategory[item.contribType] || byCategory.Other;
      bucket.count += 1;
      bucket.cents += item.amountCents;
    } else if (item.status === 'Reversed' && item.kind === 'Contribution') {
      reversedTotalCents += item.amountCents;
      reversedCount += 1;
    }
  }

  return {
    totalRecordedCount: contributions.length,
    totalRecordedCents,
    activeCount,
    activeTotalCents,
    reversedCount,
    reversedTotalCents,
    acknowledgedCount,
    byCategory,
  };
}

export function formatZarFromCents(cents) {
  const num = Number(cents || 0) / 100;
  const [whole, dec] = num.toFixed(2).split('.');
  const spacedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `R ${spacedWhole}.${dec}`;
}

export function formatShortDate(unixSeconds) {
  if (!unixSeconds) return '—';
  return new Date(Number(unixSeconds) * 1000).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(unixSeconds) {
  if (!unixSeconds) return '—';
  return new Date(Number(unixSeconds) * 1000).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function shortenAddress(address) {
  if (!address || address.length < 12) return address || 'Not connected';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function shortenHash(hash) {
  if (!hash || hash.length < 14) return hash || '—';
  return `${hash.slice(0, 6)}...${hash.slice(-4)}`;
}

export function getSnowtraceTxUrl(txHash) {
  if (!txHash) {
    return `${FUJI_CHAIN.explorerBaseUrl}/address/${ASSOCIATION_CONFIG.contractAddress}`;
  }
  return `${FUJI_CHAIN.explorerBaseUrl}/tx/${txHash}`;
}

export function getSnowtraceAddressUrl(address) {
  if (!address) return `${FUJI_CHAIN.explorerBaseUrl}`;
  return `${FUJI_CHAIN.explorerBaseUrl}/address/${address}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}