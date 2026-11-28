# TaxiLedger — Association Admin Dashboard

Admin-side frontend for the association administrator. Same stack and design system as the Driver Portal (`drivers/`): pure HTML, CSS and vanilla JS (ES modules), no build step.

## Install

Copy the `association/` folder next to your existing `drivers/` folder, then serve the project root over HTTP (ES modules do not load from `file://`):

```bash
npx serve .          # or: python3 -m http.server 8000
# open /association/html/index.html
```

## Structure

```text
association/
├── html/index.html      # Single-page shell, hash routes below
├── css/association.css  # Design tokens (identical to drivers/css/style.css), shell, tables, forms, audit chain
├── js/config.js         # Chain config, association info, contribution types, reversal reason codes
├── js/app.js            # Router, views, demo ledger, simulated signing, toasts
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

## Demo mode (current)

`ASSOCIATION_CONFIG.contractAddress` is empty, so `app.js` runs on an in-memory demo ledger (resets on reload). Every write goes through `sign(label, run)`, which fakes a wallet signature and returns a fake tx hash.

## Connecting the real contract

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
