# TaxiLedger — Driver Portal

The TaxiLedger Driver Portal is a pure HTML, CSS, and vanilla JavaScript frontend for taxi operators (drivers) to inspect contributions logged on **Avalanche Fuji C-Chain (43113)** without relying on a backend database.

## Implemented Driver Portal Features

1. **Driver Dashboard (`drivers/html/index.html`)**
   - Total recorded entries and gross logged amount
   - Active contributions total (excluding reversed rows)
   - Reversed contributions count and superseded amount
   - Driver-acknowledged count and recent contribution activity table
   - Active totals broken down by `Monthly`, `Membership`, `Maintenance`, and `Other`

2. **Contribution History (`drivers/html/contributions.html`)**
   - Segmented filtering across `All`, `Monthly`, `Membership`, `Maintenance`, and `Other`
   - Status filter (`Active` / `Reversed`), live search by ID/note/tx hash, and CSV export

3. **Transaction Details (`drivers/html/contribution-details.html`)**
   - Transaction ID, amount recorded (ZAR formatted from cents), recording timestamp, admin recorder wallet, block number, and note hash
   - Full immutable **Reversal and Correction History** chain linking original, reversal, and correction rows via `relatedId`
   - Direct Avalanche Fuji Snowtrace verification link (`https://testnet.snowtrace.io/tx/...`)
   - Optional driver acknowledgment (`acknowledgeContribution(id)`)

4. **Driver Profile (`drivers/html/profile.html`)**
   - Driver reference code (e.g. `JHB-001`) and `bytes32` on-chain key
   - Bound wallet address and account status (`Active` / `Deactivated`)
   - Association deployment metadata (name, nameHash, admin address, network)

5. **Association Transparency (`drivers/html/transparency.html`)**
   - Read-only public association summary and anonymised member standings

## Connecting a Deployed Fuji Contract

Open `drivers/js/config.js` and set `ASSOCIATION_CONFIG.contractAddress` to the deployed `TaxiLedger.sol` address on Avalanche Fuji (`43113`). While empty, the portal runs with a deterministic local Demo Ledger mirroring the exact Solidity structs and events, and supports switching between demo driver profiles (`JHB-001`, `JHB-002`, `JHB-003`) or connecting MetaMask / Core Wallet.
