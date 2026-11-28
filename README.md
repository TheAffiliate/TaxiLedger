# TaxiLedger

Blockchain contribution ledger for South African taxi associations (Avalanche Fuji hackathon prototype).

## Smart contract

Core logic lives in [`src/TaxiLedger.sol`](src/TaxiLedger.sol). Integration notes: [`docs/CONTRACT.md`](docs/CONTRACT.md).

### Design choices (security + decentralization)

| Choice | Rationale |
|--------|-----------|
| No custodial ETH/AVAX | Ledger only; no payment or reentrancy surface |
| Single `admin` per deploy | Matches one association; `transferAdmin` for handover |
| Append-only rows | Reversals/corrections add history; originals stay visible |
| `bytes32` member refs | Opaque on-chain IDs; no PII |
| `walletToMemberRef` | Members resolve their record without a central database |
| Custom errors | Clear reverts; lower gas than long strings |
| Capped pagination (`≤100`) | View calls stay bounded for RPC |

## Prerequisites

- [Foundry](https://book.getfoundry.sh/getting-started/installation)

```powershell
# After installing Foundry:
cd "c:\Users\Goose\Desktop\OKX Hackathon"
git submodule update --init --recursive
forge test
```

If `forge-std/Test.sol` is missing after clone, either run the submodule command above or:

```powershell
forge install foundry-rs/forge-std
```

**IDE red squiggle on `import "forge-std/Test.sol"`:** Foundry is fine if `forge test` passes. Point the Solidity extension at Foundry (`foundry.toml` + `remappings.txt` in the repo root) and reload the window.

## Fuji deployment (current)

| Field | Value |
|-------|--------|
| Contract | `0x73C798659bc7E6a1742bD2caCAb70072651f4596` |
| Admin | `0xeDCF68481377B5a416633A90716EFf014F27cD55` |
| Explorer | [Snowtrace testnet](https://testnet.snowtrace.io/address/0x73C798659bc7E6a1742bD2caCAb70072651f4596) |

Details: [`deployments/fuji.json`](deployments/fuji.json)

## Deploy (Fuji)

1. Copy `.env.example` → `.env` and set `DEPLOYER_PRIVATE_KEY` (test wallet only).
2. Fund deployer with Fuji AVAX from a [faucet](https://faucet.avax.network/).
3. Run:

```powershell
forge script script/Deploy.s.sol:Deploy --rpc-url fuji --broadcast
```

## Frontend (Driver Portal + Admin)

### GitHub Pages (live demo)

Pushes to `main` deploy the static portals via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

| URL | Role |
|-----|------|
| https://theaffiliate.github.io/TaxiLedger/ | Redirects to portal hub |
| https://theaffiliate.github.io/TaxiLedger/portal/ | Driver + association entry |
| https://theaffiliate.github.io/TaxiLedger/html/index.html | Driver dashboard |
| https://theaffiliate.github.io/TaxiLedger/association/html/index.html | Association admin |

First deploy: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### Local paths

| Path | Role |
|------|------|
| [`portal/index.html`](portal/index.html) | Unified portal hub |
| [`association/html/index.html`](association/html/index.html) | Register, record, reverse, correct (admin wallet) |
| [`html/index.html`](html/index.html) | Member dashboard (live or demo) |
| [`html/transparency.html`](html/transparency.html) | Public association stats from chain |

Live demo steps: [`docs/DEMO.md`](docs/DEMO.md)

Serve locally: `python -m http.server 8080` → open `http://localhost:8080/portal/`

## Hackathon track coverage

- Register association → constructor + admin
- Register members → `registerMember`
- Record contributions → `recordContribution`
- Verifiable records → public `contributions` + `ContributionRecorded` events + Snowtrace