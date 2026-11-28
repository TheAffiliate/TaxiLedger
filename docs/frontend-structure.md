# TaxiLedger Driver Portal — Frontend Structure

```text
drivers/
├── html/
│   ├── index.html                 # 01. Driver Dashboard
│   ├── contributions.html         # 02. Contribution History
│   ├── contribution-details.html  # 03. Transaction Details + Reversal/Correction Chain
│   ├── profile.html               # 04. Driver Profile
│   └── transparency.html          # Public Association Transparency Ledger
│
├── css/
│   ├── style.css                  # Design tokens, workspace shell, sidebar, topbar, tables, modals
│   ├── dashboard.css              # Dashboard KPI cards, driver strip, category breakdown
│   ├── contributions.css          # History filter toolbar, detail grid, audit chain timeline, profile layout
│   └── responsive.css             # Tablet/mobile breakpoints, slide-over nav drawer, stacked mobile tables
│
├── js/
│   ├── config.js                  # Fuji chain config (43113), ABI, association info, demo dataset
│   ├── wallet.js                  # MetaMask / Core Wallet EIP-1193 connect, chain guard, demo wallet switcher
│   ├── contract.js                # ethers v6 read/acknowledge layer, audit chain builder, ZAR/date formatters
│   ├── app.js                     # Shared navigation state, topbar wallet UI, Fuji guard banner, modal
│   ├── dashboard.js               # Driver Dashboard renderer
│   └── contributions.js           # History, Details, Profile, and Transparency renderers
│
└── docs/
    ├── README.md                  # Overview and Fuji contract connection guide
    └── frontend-structure.md      # Directory and module architecture reference
```

## Module Responsibilities

- `config.js`: Central configuration and `TAXI_LEDGER_ABI` matching `TaxiLedger.sol`. Amounts are stored in integer ZAR cents (`uint256`).
- `wallet.js`: Persists wallet session in `localStorage`, enforces Chain ID `43113` via `wallet_switchEthereumChain` / `wallet_addEthereumChain`, and dispatches `taxiledger:wallet-changed` events.
- `contract.js`: Queries `TaxiLedger.sol` via `ethers` v6 when `contractAddress` is configured, or serves the structured demo dataset. Computes net active totals excluding `Reversed` entries and assembles chronological `Contribution -> Reversal -> Correction` chains.
- `app.js`: Initializes the shared sidebar, mobile drawer, wallet connection modal, and network guard banner across all pages.
