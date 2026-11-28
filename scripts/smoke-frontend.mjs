/**
 * Frontend smoke: config alignment, encoding, ledger-service imports.
 * Run from repo root: node scripts/smoke-frontend.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

const fuji = JSON.parse(readFileSync(join(root, 'deployments/fuji.json'), 'utf8'));

const configUrl = pathToFileURL(join(root, 'js/config.js')).href;
const encodingUrl = pathToFileURL(join(root, 'js/encoding.js')).href;
const chainReadUrl = pathToFileURL(join(root, 'js/chain-read.js')).href;
const assocConfigUrl = pathToFileURL(join(root, 'association/js/config.js')).href;
const ledgerSvcUrl = pathToFileURL(join(root, 'association/js/ledger-service.js')).href;

const { ASSOCIATION_CONFIG, CONTRIBUTION_TYPES } = await import(configUrl);
const { memberRefFromCode, noteToHash, mapContributionRow } = await import(encodingUrl);
const { isLiveContractConfigured, getReadOnlyContract } = await import(chainReadUrl);
const { ADMIN, NAME_HASH } = await import(assocConfigUrl);
const { ledgerService, TYPE_INDEX } = await import(ledgerSvcUrl);

assert.equal(ASSOCIATION_CONFIG.contractAddress.toLowerCase(), fuji.address.toLowerCase());
assert.equal(ASSOCIATION_CONFIG.adminAddress.toLowerCase(), fuji.admin.toLowerCase());
assert.equal(NAME_HASH.toLowerCase(), fuji.associationNameHash.toLowerCase());
assert.equal(ADMIN.toLowerCase(), fuji.admin.toLowerCase());
assert.ok(isLiveContractConfigured());

const ref = memberRefFromCode('JHB-001');
assert.equal(
  ref.toLowerCase(),
  ASSOCIATION_CONFIG.knownMemberCodes['JHB-001'].toLowerCase(),
  'JHB-001 memberRef must match knownMemberCodes'
);

assert.equal(TYPE_INDEX.Monthly, 0);
assert.equal(TYPE_INDEX.Membership, 1);
assert.equal(noteToHash('test note').length, 66);

const mockC = {
  id: 1n,
  memberRef: ref,
  amountCents: 35000n,
  contribType: 0,
  recordedAt: 1n,
  recordedBy: ASSOCIATION_CONFIG.adminAddress,
  noteHash: noteToHash('November levy'),
  status: 0,
  kind: 0,
  relatedId: 0n,
  reasonCode: 0,
};
const row = mapContributionRow(mockC, 'JHB-001');
assert.equal(row.memberCode, 'JHB-001');
assert.equal(row.contribType, CONTRIBUTION_TYPES[0]);
assert.equal(row.status, 'Active');

assert.ok(ledgerService.isLive());
const contract = getReadOnlyContract();
const stats = await contract.getAssociationStats();
const members = Number(stats.membersRegistered ?? stats[0]);
const totalCents = Number(stats.activeTotalCents ?? stats[1]);
const contribCount = Number(stats.contributionCount ?? stats[2]);
console.log('Fuji contract stats:', { members, totalCents, contribCount });

const nextId = Number(await contract.nextContributionId());
assert.ok(nextId >= 1, 'nextContributionId should be >= 1');

console.log('smoke-frontend: PASS');
process.exit(0);