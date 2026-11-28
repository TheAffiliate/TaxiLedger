/* TaxiLedger — member ref & amount encoding (matches TaxiLedger.sol + tests) */

import { id, keccak256, toUtf8Bytes, parseUnits } from 'ethers';
import { ASSOCIATION_CONFIG, CONTRIBUTION_TYPES, CONTRIBUTION_STATUS, RECORD_KINDS } from './config.js';

const ZERO_HASH = '0x0000000000000000000000000000000000000000000000000000000000000000';

export function memberRefFromCode(code) {
  return id(String(code).trim());
}

export function zarStringToCents(amountStr) {
  const cleaned = String(amountStr).trim().replace(/\s/g, '');
  if (!cleaned) throw new Error('Enter an amount');
  const parsed = parseUnits(cleaned, 2);
  return BigInt(parsed);
}

export function noteToHash(note) {
  const text = String(note || '').trim();
  if (!text) return ZERO_HASH;
  return keccak256(toUtf8Bytes(text));
}

export function mapContributionRow(c, memberCode = 'Member') {
  return {
    id: Number(c.id),
    memberCode,
    memberRef: c.memberRef,
    amountCents: Number(c.amountCents),
    contribType: CONTRIBUTION_TYPES[Number(c.contribType)] || 'Other',
    recordedAt: Number(c.recordedAt),
    recordedBy: c.recordedBy,
    note: 'On-chain note hash',
    noteHash: c.noteHash,
    status: CONTRIBUTION_STATUS[Number(c.status)] || 'Active',
    kind: RECORD_KINDS[Number(c.kind)] || 'Contribution',
    relatedId: Number(c.relatedId),
    reasonCode: Number(c.reasonCode) ? String(c.reasonCode) : '',
    txHash: '',
    blockNumber: null,
    acknowledged: false,
  };
}

export function lookupMemberCode(memberRef) {
  if (!memberRef) return 'Member';
  const known = ASSOCIATION_CONFIG.knownMemberCodes || {};
  const lower = String(memberRef).toLowerCase();
  for (const [code, ref] of Object.entries(known)) {
    if (String(ref).toLowerCase() === lower) return code;
  }
  return `REF-${String(memberRef).slice(2, 8).toUpperCase()}`;
}