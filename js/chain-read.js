/* TaxiLedger — shared on-chain read helpers */

import { Contract, JsonRpcProvider } from 'ethers';
import { ASSOCIATION_CONFIG, FUJI_CHAIN } from './config.js';
import { TAXI_LEDGER_ABI } from './abi.js';
import { lookupMemberCode, mapContributionRow } from './encoding.js';

export function isLiveContractConfigured() {
  return Boolean(ASSOCIATION_CONFIG.contractAddress && ASSOCIATION_CONFIG.contractAddress.startsWith('0x'));
}

export function getReadOnlyContract() {
  if (!isLiveContractConfigured()) return null;
  const provider = new JsonRpcProvider(FUJI_CHAIN.rpcUrl);
  return new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, provider);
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