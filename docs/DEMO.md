# TaxiLedger — Live Fuji demo script

## Serve the frontend (required for ES modules + ethers)

From the repo root:

```powershell
cd "c:\Users\Goose\Desktop\OKX Hackathon"
python -m http.server 8080
```

Open: **http://localhost:8080/html/admin.html** (do not open `file://` paths).

Contract (Fuji): `0x73C798659bc7E6a1742bD2caCAb70072651f4596`  
Admin wallet: `0xeDCF68481377B5a416633A90716EFf014F27cD55`

## Judge flow (on-chain)

1. **Admin** — open `html/admin.html`, connect **admin wallet** on Fuji (test AVAX).
2. **Register member** — code `JHB-001`, member wallet = a second Fuji test wallet address.
3. **Record contribution** — e.g. `JHB-001`, amount `350.00`, type Monthly.
4. **Member** — driver portal → Connect Wallet (MetaMask/Core) with the **member** wallet.
5. **Verify** — Dashboard / Contributions show live data; Snowtrace link on contract address.
6. **Differentiator** — Admin: reverse the contribution ID, then record correction linked to that ID; open **Contribution details** for audit chain.
7. **Transparency** — `html/transparency.html` reads live stats from the contract.

## Demo mode (no wallet txs)

Wallet modal → select a **Demo Driver** profile to use the local sample ledger (hackathon backup).

## Refresh ABI after contract changes

```powershell
forge build
# regenerate js/abi.js from artifact (PowerShell):
$abi = (Get-Content "out/TaxiLedger.sol/TaxiLedger.json" -Raw | ConvertFrom-Json).abi
"export const TAXI_LEDGER_ABI = $($abi | ConvertTo-Json -Depth 30 -Compress);" | Set-Content -Encoding utf8 "js/abi.js"
```