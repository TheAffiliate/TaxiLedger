/* TaxiLedger Driver Portal — Contract Read/Acknowledge Layer & Formatters */

import { BrowserProvider, Contract, JsonRpcProvider } from 'ethers';
import {
  ASSOCIATION_CONFIG,
  CONTRIBUTION_STATUS,
  CONTRIBUTION_TYPES,
  DEMO_CONTRIBUTIONS,
  DEMO_DRIVERS,
  FUJI_CHAIN,
  RECORD_KINDS,
  TAXI_LEDGER_ABI,
} from './config.js';
import { getWalletState, hasInjectedWallet } from './wallet.js';

const ACK_STORAGE_KEY = 'taxiledger_demo_acks_v1';

function getStoredDemoAcks() {
  try {
    const raw = window.localStorage.getItem(ACK_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDemoAck(id) {
  try {
    const current = getStoredDemoAcks();
    current[String(id)] = true;
    window.localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage issues
  }
}

export function isLiveContractConfigured() {
  return Boolean(ASSOCIATION_CONFIG.contractAddress && ASSOCIATION_CONFIG.contractAddress.startsWith('0x'));
}

function getReadOnlyContract() {
  if (!isLiveContractConfigured()) return null;
  const provider = new JsonRpcProvider(FUJI_CHAIN.rpcUrl);
  return new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, provider);
}

function getDemoDriverByWallet(address) {
  if (!address) return null;
  const lower = address.toLowerCase();
  return DEMO_DRIVERS.find((d) => d.wallet.toLowerCase() === lower) || null;
}

function hydrateDemoContributions() {
  const acks = getStoredDemoAcks();
  return DEMO_CONTRIBUTIONS.map((item) => ({
    ...item,
    acknowledged: Boolean(item.acknowledged || acks[String(item.id)]),
  }));
}

export async function fetchDriverProfile() {
  const walletState = getWalletState();
  if (!walletState.connectedAddress) {
    return { connected: false, driver: null, source: 'none', wallet: null };
  }

  if (isLiveContractConfigured() && walletState.mode === 'injected') {
    const contract = getReadOnlyContract();
    const memberRef = await contract.memberByWallet(walletState.connectedAddress);
    const member = await contract.members(memberRef);
    if (member && member.exists) {
      return {
        connected: true,
        source: 'fuji-contract',
        wallet: member.wallet,
        driver: {
          code: `REF-${memberRef.slice(2, 8).toUpperCase()}`,
          memberRef,
          wallet: member.wallet,
          registeredAt: Number(member.registeredAt),
          active: Boolean(member.active),
          routeLabel: 'On-chain Registered Member',
        },
      };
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
    const ids = await contract.getMemberContributions(profile.driver.memberRef);
    const items = await Promise.all(
      ids.map(async (rawId) => {
        const id = Number(rawId);
        const c = await contract.getContribution(id);
        const ack = await contract.acknowledgedByMember(id);
        return {
          id: Number(c.id),
          memberCode: profile.driver.code,
          memberRef: c.memberRef,
          amountCents: Number(c.amountCents),
          contribType: CONTRIBUTION_TYPES[Number(c.contribType)] || 'Other',
          recordedAt: Number(c.recordedAt),
          recordedBy: c.recordedBy,
          note: 'Verified on-chain note hash',
          noteHash: c.noteHash,
          status: CONTRIBUTION_STATUS[Number(c.status)] || 'Active',
          kind: RECORD_KINDS[Number(c.kind)] || 'Contribution',
          relatedId: Number(c.relatedId),
          reasonCode: '',
          txHash: '',
          blockNumber: null,
          acknowledged: Boolean(ack),
        };
      })
    );
    items.sort((a, b) => b.recordedAt - a.recordedAt || b.id - a.id);
    return { profile, contributions: items };
  }

  const all = hydrateDemoContributions();
  const mine = all
    .filter((item) => item.memberCode === profile.driver.code)
    .sort((a, b) => b.recordedAt - a.recordedAt || b.id - a.id);

  return { profile, contributions: mine };
}

export async function fetchContributionById(id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return { profile: await fetchDriverProfile(), record: null, chain: [] };
  }

  const { profile, contributions } = await fetchDriverContributions();
  const allDemo = hydrateDemoContributions();

  const match =
    contributions.find((c) => c.id === numericId) ||
    allDemo.find((c) => c.id === numericId) ||
    null;

  if (!match) {
    return { profile, record: null, chain: [] };
  }

  const pool = contributions.length > 0 && contributions.some((c) => c.id === numericId)
    ? contributions
    : allDemo;

  const chain = buildAuditChain(pool, numericId);
  return { profile, record: match, chain };
}

export async function fetchAssociationTransparency() {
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
  };
}

export async function acknowledgeContributionRecord(id) {
  const walletState = getWalletState();
  if (!walletState.connectedAddress) {
    throw new Error('Connect your driver wallet before acknowledging a record.');
  }

  if (isLiveContractConfigured() && walletState.mode === 'injected' && hasInjectedWallet()) {
    const provider = new BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    const contract = new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, signer);
    const tx = await contract.acknowledgeContribution(Number(id));
    await tx.wait();
    return { txHash: tx.hash, mode: 'fuji-contract' };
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

/* Formatting & Safe Escaping Utilities */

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
  if (!txHash) return `${FUJI_CHAIN.explorerBaseUrl}`;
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
