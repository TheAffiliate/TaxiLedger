/* TaxiLedger — shared on-chain read helpers */

import { BrowserProvider, Contract, JsonRpcProvider } from 'ethers';
import { ASSOCIATION_CONFIG, FUJI_CHAIN } from './config.js';
import { TAXI_LEDGER_ABI } from './abi.js';
import { lookupMemberCode, mapContributionRow } from './encoding.js';

const LOG_CHUNK = 99;
const DEFAULT_SCAN_BLOCKS = 15000;

export function isLiveContractConfigured() {
  return Boolean(ASSOCIATION_CONFIG.contractAddress && ASSOCIATION_CONFIG.contractAddress.startsWith('0x'));
}

export function getReadProvider() {
  if (typeof window !== 'undefined' && window.ethereum) {
    return new BrowserProvider(window.ethereum);
  }
  return new JsonRpcProvider(FUJI_CHAIN.rpcUrl);
}

export function getReadOnlyContract() {
  if (!isLiveContractConfigured()) return null;
  const provider = getReadProvider();
  return new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, provider);
}

/** Normalize ethers Result / tuple from members(bytes32). */
export function parseMemberStruct(raw) {
  if (!raw) {
    return { memberRef: null, wallet: null, registeredAt: 0, active: false, exists: false };
  }
  const exists = Boolean(raw.exists ?? raw[4]);
  const wallet = raw.wallet ?? raw[1] ?? null;
  const active = Boolean(raw.active ?? raw[3]);
  const registeredAt = Number(raw.registeredAt ?? raw[2] ?? 0);
  const memberRef = raw.memberRef ?? raw[0] ?? null;
  return { memberRef, wallet, registeredAt, active, exists };
}

/**
 * Discover member refs via MemberRegistered logs (Fuji RPC caps eth_getLogs range).
 */
export async function discoverMemberRefs(contract) {
  const provider = contract.runner?.provider;
  if (!provider) return [];

  const latest = Number(await provider.getBlockNumber());
  const fromConfigured = Number(ASSOCIATION_CONFIG.deploymentFromBlock ?? 0);
  const scanBack = Number(ASSOCIATION_CONFIG.logScanBlocksBack ?? DEFAULT_SCAN_BLOCKS);
  const start = fromConfigured > 0 ? fromConfigured : Math.max(0, latest - scanBack);

  const refs = new Set();
  for (let from = start; from <= latest; from += LOG_CHUNK) {
    const to = Math.min(from + LOG_CHUNK - 1, latest);
    try {
      const events = await contract.queryFilter(contract.filters.MemberRegistered(), from, to);
      for (const ev of events) {
        const ref = ev.args?.memberRef ?? ev.args?.[0];
        if (ref) refs.add(ref);
      }
    } catch {
      // skip chunk (RPC limit or transient error)
    }
  }
  return [...refs];
}

export async function loadRegisteredMembers(contract, extraRefs = []) {
  const discovered = await discoverMemberRefs(contract);
  const refs = new Set(discovered);
  for (const ref of extraRefs) {
    if (ref) refs.add(ref);
  }

  const members = [];
  for (const ref of refs) {
    try {
      const parsed = parseMemberStruct(await contract.members(ref));
      if (!parsed.exists) continue;
      const code = lookupMemberCode(ref);
      members.push({
        code,
        wallet: parsed.wallet,
        active: parsed.active,
        at: parsed.registeredAt,
        memberRef: ref,
      });
    } catch {
      // skip
    }
  }
  members.sort((a, b) => a.code.localeCompare(b.code));
  return members;
}

export async function loadMemberContributionRows(contract, memberRef, memberCode) {
  const count = await contract.getMemberContributionCount(memberRef);
  const total = Number(count);
  if (total === 0) return [];

  const ids = await contract.getMemberContributionIds(memberRef, 0, Math.min(total, 100));
  const items = await Promise.all(
    ids.map(async (rawId) => {
      const c = await contract.getContribution(rawId);
      return mapContributionRow(c, memberCode);
    })
  );
  items.sort((a, b) => b.recordedAt - a.recordedAt || b.id - a.id);
  return items;
}

export async function loadRecentAssociationContributions(contract, max = 25) {
  const stats = await contract.getAssociationStats();
  const total = Number(stats.contributionCount ?? stats[2] ?? 0);
  if (total === 0) return { stats, items: [] };

  const start = Math.max(1, total - max + 1);
  const items = [];
  for (let id = total; id >= start; id -= 1) {
    const c = await contract.getContribution(id);
    const memberCode = lookupMemberCode(c.memberRef);
    items.push(mapContributionRow(c, memberCode));
  }
  return { stats, items };
}