/* TaxiLedger — shared on-chain read helpers */

import { Contract, JsonRpcProvider } from 'ethers';
import { ASSOCIATION_CONFIG, FUJI_CHAIN } from './config.js';
import { TAXI_LEDGER_ABI } from './abi.js';
import { lookupMemberCode, mapContributionRow } from './encoding.js';

const LOG_CHUNK = 99;
const DEFAULT_MAX_LOG_CHUNKS = 35;

const READ_RPC_URLS = [
  'https://avalanche-fuji-c-chain-rpc.publicnode.com',
  'https://rpc.ankr.com/avalanche_fuji',
  FUJI_CHAIN.rpcUrl,
];

let cachedReadProvider = null;

export function isLiveContractConfigured() {
  return Boolean(ASSOCIATION_CONFIG.contractAddress && ASSOCIATION_CONFIG.contractAddress.startsWith('0x'));
}

/**
 * Always use a public HTTP RPC for reads — never MetaMask (wallet RPC rejects heavy eth_getLogs).
 */
export function getReadProvider() {
  if (cachedReadProvider) return cachedReadProvider;
  const url = ASSOCIATION_CONFIG.readRpcUrl || READ_RPC_URLS[0];
  cachedReadProvider = new JsonRpcProvider(url, FUJI_CHAIN.chainId);
  return cachedReadProvider;
}

export function getReadOnlyContract() {
  if (!isLiveContractConfigured()) return null;
  return new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, getReadProvider());
}

/** Normalize ethers Result / tuple from members(bytes32). */
export async function assertMemberReadyForContribution(memberRef, memberCode = 'This member') {
  const contract = getReadOnlyContract();
  if (!contract || !memberRef) {
    throw new Error('Live contract is not configured.');
  }
  const parsed = parseMemberStruct(await contract.members(memberRef));
  if (!parsed.exists) {
    throw new Error(
      `${memberCode} is not registered on Fuji yet. Open Association dashboard → Members, register the driver code, then record the contribution.`
    );
  }
  if (!parsed.active) {
    throw new Error(`${memberCode} is deactivated on-chain and cannot receive new contribution entries.`);
  }
}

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
 * Discover member refs via MemberRegistered logs (public RPC only; capped chunks).
 */
export async function discoverMemberRefs(contract, options = {}) {
  const provider = contract.runner?.provider;
  if (!provider) return [];

  const maxChunks = Number(options.maxChunks ?? ASSOCIATION_CONFIG.maxLogChunks ?? DEFAULT_MAX_LOG_CHUNKS);
  const latest = Number(await provider.getBlockNumber());
  const fromConfigured = Number(ASSOCIATION_CONFIG.deploymentFromBlock ?? 0);
  const scanBack = Number(ASSOCIATION_CONFIG.logScanBlocksBack ?? 8000);
  const earliest = fromConfigured > 0 ? fromConfigured : Math.max(0, latest - scanBack);

  const refs = new Set();
  let to = latest;
  let chunks = 0;

  while (to >= earliest && chunks < maxChunks) {
    const from = Math.max(earliest, to - LOG_CHUNK + 1);
    try {
      const events = await contract.queryFilter(contract.filters.MemberRegistered(), from, to);
      for (const ev of events) {
        const ref = ev.args?.memberRef ?? ev.args?.[0];
        if (ref) refs.add(ref);
      }
    } catch {
      break;
    }
    to = from - 1;
    chunks += 1;
  }
  return [...refs];
}

export async function loadRegisteredMembers(contract, extraRefs = [], options = {}) {
  const refs = new Set();
  for (const ref of extraRefs) {
    if (ref) refs.add(ref);
  }

  if (options.deepScan) {
    const discovered = await discoverMemberRefs(contract, options);
    for (const ref of discovered) refs.add(ref);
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