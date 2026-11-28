# TaxiLedger — Association Admin Dashboard

Admin-side frontend for the association administrator. Same stack as the driver portal (`html/`): pure HTML, CSS and vanilla JS (ES modules), no build step. Configuration and ABI are shared via `js/config.js` and `js/abi.js`.

## Install

Serve the **project root** over HTTP (ES modules do not load from `file://`):

```bash
python -m http.server 8080
# Hub:  http://localhost:8080/portal/
# Admin: http://localhost:8080/association/html/index.html
```

## Structure

```text
association/
├── html/index.html      # Single-page shell, hash routes below
├── css/association.css  # Design tokens (identical to drivers/css/style.css), shell, tables, forms, audit chain
├── js/config.js         # Re-exports root js/config.js
├── js/ledger-service.js # Fuji reads/writes (ethers)
├── js/app.js            # Router, views; live mode or demo ledger
└── docs/README.md
```

## Screens (hash routes)

| Route | Screen |
|-------|--------|
| `#dashboard` | Hero total, KPIs, recent activity, category breakdown, member standings |
| `#members` | List, `registerMember(ref, wallet)`, deactivate |
| `#record` | `recordContribution(ref, amount, type, noteHash)` |
| `#contributions` | Full ledger, type/status/member filters, search |
| `#contribution-<id>` | Detail, audit chain, `reverseContribution`, `recordCorrection` |
| `#contract-info` | Contract, admin wallet, what the ledger does and does not prove |

## Live vs demo

When `js/config.js` has a `contractAddress`, the association SPA runs in **LIVE** mode: loads rows from Fuji, connects MetaMask/Core, and calls `TaxiLedger.sol`. Clear `contractAddress` to fall back to the in-page demo ledger.

## Contract audit

See `docs/ASSOCIATION-INTEGRATION-AUDIT.md` for the write/read mapping and known limits.

## Connecting the real contract (legacy note)

1. Set `ASSOCIATION_CONFIG.contractAddress` in `js/config.js`.
2. Replace the `members` and `ledger` arrays with reads: `getAssociationStats()`, `getMemberContributions(ref)`, `getContribution(id)`.
3. Replace the body of each `sign(...)` callback with the matching ethers v6 call and return `tx.hash` after `await tx.wait()`:
   `registerMember`, `deactivateMember`, `recordContribution`, `reverseContribution`, `recordCorrection`.
4. Amounts are integer ZAR cents (`uint256`). `noteHash` is `keccak256` of the UTF-8 note; the demo uses a placeholder hash.
5. Reuse `drivers/js/wallet.js` for the chain guard (43113) and wallet connect; the topbar wallet button is `#wallet-btn`.

## Notes

- Active total counts only rows with status `Active`. Reversed originals and reversal rows are excluded.
- A reversal marker row has `kind: 'Reversal'` and `relatedId` pointing at the original; a correction row has `kind: 'Correction'` and `relatedId` pointing at the reversed original.
- Copy rule from the plan: say "recorded contribution", never "payment confirmed".
