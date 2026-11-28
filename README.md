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
forge install foundry-rs/forge-std --no-commit
forge test
```

## Deploy (Fuji)

1. Copy `.env.example` → `.env` and set `DEPLOYER_PRIVATE_KEY` (test wallet only).
2. Fund deployer with Fuji AVAX from a [faucet](https://faucet.avax.network/).
3. Run:

```powershell
forge script script/Deploy.s.sol:Deploy --rpc-url fuji --broadcast
```

## Hackathon track coverage

- Register association → constructor + admin
- Register members → `registerMember`
- Record contributions → `recordContribution`
- Verifiable records → public `contributions` + `ContributionRecorded` events + Snowtrace