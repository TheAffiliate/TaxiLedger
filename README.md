# TaxiLedger

**TaxiLedger** is a blockchain-backed contribution ledger for South African taxi associations. It records what the association administrator logged, when they logged it, and how mistakes are reversed or corrected without silent edits. It does **not** move money on-chain and is **not** proof that cash was received.

Built for the OKX hackathon (Johannesburg). Deployed on **Avalanche Fuji** (chain id `43113`).

Repository: [github.com/TheAffiliate/TaxiLedger](https://github.com/TheAffiliate/TaxiLedger)

## Why this exists

Associations collect ranks levies, membership fees, and maintenance contributions daily. Members and auditors need a shared record that cannot be quietly changed. TaxiLedger keeps an append-only history: active rows count toward totals, reversed rows stay visible, and corrections link back to the entry they replace.

## What you get

| Layer | What it does |
|-------|----------------|
| **Smart contract** | One deploy per association: register members, record contributions, reverse, correct, member acknowledgement |
| **Driver portal** | Wallet-linked drivers view totals, contribution history, and public transparency |
| **Association admin** | Full admin UI: members, recording, reversal/correction audit chains |
| **Portal hub** | Single entry page linking driver, admin, and transparency views |

## Live demo (GitHub Pages)

Static frontends deploy on every push to `main` via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

After the first successful workflow run, enable **Settings → Pages → Build and deployment → Source: GitHub Actions** if Pages is not already active.

| URL | Purpose |
|-----|---------|
| [theaffiliate.github.io/TaxiLedger/](https://theaffiliate.github.io/TaxiLedger/) | Root redirect to portal hub |
| […/TaxiLedger/portal/](https://theaffiliate.github.io/TaxiLedger/portal/) | Portal hub |
| […/TaxiLedger/html/index.html](https://theaffiliate.github.io/TaxiLedger/html/index.html) | Driver dashboard |
| […/TaxiLedger/association/html/index.html](https://theaffiliate.github.io/TaxiLedger/association/html/index.html) | Association admin |

On-chain reads use the Fuji RPC configured in [`js/config.js`](js/config.js). Admin writes require MetaMask (or compatible wallet) on Fuji with the association admin address.

## Fuji deployment (current)

| Field | Value |
|-------|--------|
| Contract | `0x73C798659bc7E6a1742bD2caCAb70072651f4596` |
| Admin | `0xeDCF68481377B5a416633A90716EFf014F27cD55` |
| Association | Gauteng Demo Taxi Association (name stored off-chain; hash on-chain) |
| Explorer | [Snowtrace Fuji](https://testnet.snowtrace.io/address/0x73C798659bc7E6a1742bD2caCAb70072651f4596) |

Canonical JSON: [`deployments/fuji.json`](deployments/fuji.json). Contract reference: [`docs/CONTRACT.md`](docs/CONTRACT.md).

## Repository layout

```text
src/TaxiLedger.sol          # Smart contract
test/TaxiLedger.t.sol       # Foundry tests
script/Deploy.s.sol         # Fuji deploy script
js/                         # Shared ABI, config, wallet, chain readers (driver + admin)
html/                       # Driver portal pages
association/                # Association admin SPA (hash routes)
portal/                     # Unified portal hub
deployments/                # Network-specific addresses
docs/                       # DEMO, contract notes, integration audit
.github/workflows/pages.yml # GitHub Pages deploy
```

Association integration notes: [`docs/ASSOCIATION-INTEGRATION-AUDIT.md`](docs/ASSOCIATION-INTEGRATION-AUDIT.md). Demo script: [`docs/DEMO.md`](docs/DEMO.md).

## Smart contract (summary)

Source: [`src/TaxiLedger.sol`](src/TaxiLedger.sol).

**Design highlights**

| Choice | Rationale |
|--------|-----------|
| No custodial AVAX | Ledger only; no payment or reentrancy surface |
| Single `admin` per deploy | One association per contract; `transferAdmin` for handover |
| Append-only rows | Reversals and corrections add history; originals stay visible |
| `bytes32` member refs | Opaque codes (e.g. `JHB-001` hashed); no PII on-chain |
| `walletToMemberRef` | Drivers resolve their ref from a connected wallet |
| Pagination cap (100) | View calls stay bounded for RPC |

**Main flows**

1. `registerMember(memberRef, wallet)` (admin)
2. `recordContribution(memberRef, amountCents, type, noteHash)` (admin)
3. `reverseContribution(originalId, reasonCode, noteHash)` then `recordCorrection(..., originalId)` (admin)
4. `acknowledgeContribution(id)` (member wallet)

Member ref encoding must match the frontend: `keccak256(bytes("JHB-001"))` / `ethers.id("JHB-001")`. Amounts are **ZAR cents** (`uint256`).

## Prerequisites

- [Foundry](https://book.getfoundry.sh/getting-started/installation) for build, test, and deploy
- [Git](https://git-scm.com/) with submodules initialized
- Optional: Python 3 or any static server for local frontends
- Optional: MetaMask or Core Wallet on Avalanche Fuji for live demos

## Quick start

### Clone and test the contract

```powershell
git clone https://github.com/TheAffiliate/TaxiLedger.git
cd TaxiLedger
git submodule update --init --recursive
forge test
```

If `forge-std` is missing:

```powershell
forge install foundry-rs/forge-std
```

### Run frontends locally

ES modules require HTTP (not `file://`):

```powershell
python -m http.server 8080
```

Open `http://localhost:8080/portal/`.

If `python` is unavailable, use any static server pointed at the repo root with the same path structure.

### Deploy a new contract (Fuji)

1. Copy [`.env.example`](.env.example) to `.env` and set `DEPLOYER_PRIVATE_KEY` (test wallet only; never commit `.env`).
2. Fund the deployer from the [Avalanche Fuji faucet](https://faucet.avax.network/).
3. Quote string values in `.env` if they contain spaces (Forge can reject unquoted values).
4. Broadcast:

```powershell
forge script script/Deploy.s.sol:Deploy --rpc-url fuji --broadcast --private-key $env:DEPLOYER_PRIVATE_KEY
```

5. Update [`js/config.js`](js/config.js) and [`deployments/fuji.json`](deployments/fuji.json) with the new address and admin.

Regenerate [`js/abi.js`](js/abi.js) after contract changes (see [`docs/DEMO.md`](docs/DEMO.md)).

## Frontend configuration

[`js/config.js`](js/config.js) is the single source of truth for:

- `contractAddress` and `adminAddress`
- `nameHash` and `knownMemberCodes`
- Fuji RPC and explorer URLs

The association app re-exports this via [`association/js/config.js`](association/js/config.js). When `contractAddress` is set, the association SPA runs in **live** mode; leave it empty only for offline demo ledger behavior.

## Hackathon track mapping

| Requirement | Implementation |
|-------------|----------------|
| Register association | Constructor + immutable `associationNameHash` + `admin` |
| Register members | `registerMember` |
| Record contributions | `recordContribution` |
| Verifiable records | Public `getContribution`, events, Snowtrace |
| Governance / audit | Reversal + correction chain preserved on-chain |

## Development commands

| Command | Purpose |
|---------|---------|
| `forge test` | Run contract unit tests |
| `forge build` | Compile contracts |
| `cast call <addr> "getAssociationStats()(uint256,uint256,uint256)" --rpc-url fuji` | Read on-chain stats |
| `scripts/smoke-frontend.py` | Config + RPC checks (needs Python and optional local server) |

## License

See [LICENSE](LICENSE) in the repository root.

## Disclaimer

TaxiLedger records administrative entries on a public testnet. It supports transparency and auditability for association bookkeeping. It does not replace cash reconciliation, legal proof of payment, or regulation-specific reporting. Use test keys and Fuji AVAX only for demos unless you have completed a proper security and compliance review for production.