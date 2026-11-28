# Association dashboard — integration & contract audit

Date: 2026-11-28  
Contract: `TaxiLedger.sol` on Fuji `0x73C798659bc7E6a1742bD2caCAb70072651f4596`  
Shared config: `js/config.js` (imported by `association/js/config.js`)

## Unified portal

| Entry | URL (from repo root via static server) |
|-------|----------------------------------------|
| Hub | `/portal/index.html` |
| Driver portal | `/html/index.html` |
| Association admin SPA | `/association/html/index.html` |
| Legacy admin shortcut | `/html/admin.html` → redirects to association SPA |

Driver nav “Admin” links now target the association SPA so both sides use one contract address and ABI.

## Configuration alignment

| Field | Before (association only) | After |
|-------|---------------------------|--------|
| `contractAddress` | Empty (demo-only) | Same as `js/config.js` / `deployments/fuji.json` |
| `nameHash` | Wrong demo hash | Matches deployment |
| `adminAddress` | Wrong demo address | Matches deployment |
| ABI | None in association | `TAXI_LEDGER_ABI` from `js/abi.js` |
| `memberRef` encoding | N/A in demo | `ethers.id(code)` via `memberRefFromCode()` |

## Write path audit (association → contract)

| UI action | Service method | Contract function | Argument mapping | Status |
|-----------|----------------|-------------------|------------------|--------|
| Register member | `registerMemberOnChain` | `registerMember(bytes32,address)` | `memberRef = id(code)`, wallet or `0x0` | **OK** |
| Record contribution | `recordContributionOnChain` | `recordContribution(bytes32,uint256,uint8,bytes32)` | Type index 0–3, `noteToHash(note)` | **OK** |
| Reverse entry | `reverseOnChain` | `reverseContribution(uint256,uint8,bytes32)` | Original contribution id, reason 1–4, note hash | **OK** |
| Record correction | `correctOnChain` | `recordCorrection(bytes32,uint256,uint8,bytes32,uint256)` | `reversesId` = **original** reversed contribution id (matches `TaxiLedger.sol`) | **OK** |
| Deactivate member | `deactivateOnChain` | `deactivateMember(bytes32)` | `memberRefFromCode` / cache | **OK** |

### Reason codes

UI `REASONS` uses uint8 values `1`–`4`, aligned with off-chain legend in `docs/CONTRACT.md`. Demo-era string codes (`AMOUNT_ENTRY_ERROR`, etc.) are only used in offline demo ledger rows.

### Contribution types

`TYPE_INDEX` maps UI labels to enum order in Solidity: Monthly, Membership, Maintenance, Other — same as driver portal and `js/admin.js`.

## Read path audit

| UI data | Source when live | Contract / helpers | Status |
|---------|------------------|---------------------|--------|
| All contributions | `ledger-service.refreshFromChain` | `nextContributionId`, `getContribution(id)` | **OK** |
| Member list | Known codes + `members(ref)` | Only members present in `knownMemberCodes` or registered in-session are listed | **Limitation** (see below) |
| Stats / standings | In-memory from ledger rows | Mirrors contract status/kind fields via `mapContributionRow` | **OK** |
| Note text | UI shows placeholder | On-chain stores `noteHash` only (by design) | **OK** |
| Tx links | Empty until enriched | Explorer links need tx hash from receipts (stored in `receipt.hash` on writes) | **Partial** |

### Member discovery limitation

There is no `listMembers()` on-chain. The association SPA loads members by probing `knownMemberCodes` and any code registered in the current browser session (`codeToRef` cache). New codes registered on another machine appear after refresh once added to `knownMemberCodes` or after a future event-indexer enhancement (`MemberRegistered` filters).

## Security / ops checks (manual for demo)

1. Connect wallet must be `admin` (`onlyAdmin` on all writes).
2. Fuji chain guard on connect (chain id `43113`).
3. Do not commit `.env` or private keys.
4. Empty ledger on Fuji is expected until admin registers members and records contributions.

## Residual gaps (non-blocking)

1. **Tx hash on list rows** — reads do not include transaction hash; only successful writes show hash in toasts.
2. **Block number on detail** — not returned by `getContribution`; detail shows `—` in live mode.
3. **`html/js/admin.js`** — minimal admin still exists; superseded by association SPA but still valid for quick ops.
4. **isAdmin preflight** — association wallet connect does not call `isAdmin()` before submit (contract reverts if wrong signer).

## Verification checklist

- [ ] Serve: `python -m http.server 8080` from repo root.
- [ ] Open `/portal/` and both portals.
- [ ] Association banner shows **LIVE** and Fuji contract snippet.
- [ ] Connect deployer/admin wallet on Fuji.
- [ ] Register `JHB-001`, record R 350.00 Monthly, verify on Snowtrace.
- [ ] Reverse with reason `1`, add correction; confirm chain view in contribution detail.
- [ ] Driver portal transparency reflects new totals after refresh.