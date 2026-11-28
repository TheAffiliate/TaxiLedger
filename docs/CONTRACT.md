# TaxiLedger — smart contract integration

## Network

- **Avalanche C-Chain Fuji** — chain id `43113`
- Explorer: [Snowtrace Fuji](https://testnet.snowtrace.io/)

## Deployed instance (Fuji)

| Field | Value |
|-------|--------|
| Contract | `0x73C798659bc7E6a1742bD2caCAb70072651f4596` |
| Admin | `0xeDCF68481377B5a416633A90716EFf014F27cD55` |
| Association name (off-chain) | Gauteng Demo Taxi Association |
| Name hash | `0x7d73e26ea50261b3a9da46528a568ea6294a3464ca798782bbe4fc8ad528202e` |

Machine-readable copy: [`deployments/fuji.json`](../deployments/fuji.json)

## Deployment model

One `TaxiLedger` contract **per association**. Constructor args:

| Parameter | Description |
|-----------|-------------|
| `nameHash` | `keccak256(bytes(utf8Name))` — display name stays off-chain |
| `admin` | Treasurer wallet; sole writer for members and contributions |

## Member reference encoding (frontend)

Use the same encoding everywhere (matches tests):

```ts
import { id } from "ethers"; // ethers v6: keccak256(toUtf8Bytes(ref))
const memberRef = id("JHB-001");
```

Solidity equivalent: `keccak256(bytes("JHB-001"))`.

Do **not** put real names, ID numbers, or phone numbers on-chain.

## Amounts

All amounts are **South African cents** (`uint256`): R350.00 → `35000`.

## Contribution types

| Enum value | Meaning |
|------------|---------|
| 0 | Monthly |
| 1 | Membership |
| 2 | Maintenance |
| 3 | Other |

## Record kinds

| Kind | Counted in `totalActiveCents` |
|------|-------------------------------|
| Contribution (Active) | Yes |
| Contribution (Reversed) | No (subtracted on reverse) |
| Reversal | No (audit row only) |
| Correction | Yes |

## Workflows

### Record

`recordContribution(memberRef, amountCents, contribType, noteHash)` → returns `id`

### Fix mistake

1. `reverseContribution(originalId, reasonCode, noteHash)` — original status → `Reversed`
2. `recordCorrection(memberRef, amountCents, contribType, noteHash, originalId)` — one correction per reversed original

### Member portal

`getMemberRefByWallet(connectedAddress)` → `memberRef`  
`getMemberContributionIds(memberRef, offset, limit)` — `limit` ≤ 100  
`getMemberTotalActive(memberRef)`

### Acknowledgement

`acknowledgeContribution(id)` — caller must be `members[ref].wallet` (visibility only, not payment proof).

## Security properties

- No payable functions; contract never holds funds.
- `onlyAdmin` on all administrative writes.
- Reversal allowed once per contribution; correction allowed once per reversed original.
- `transferAdmin` for treasurer handover (simple address transfer; use multisig in production).

## Events (index for UI)

- `ContributionRecorded` — all rows (contributions, reversals, corrections)
- `ContributionReversed`
- `ContributionAcknowledged`
- `MemberRegistered`, `MemberWalletUpdated`, `MemberDeactivated`
- `AdminTransferred`

## Local commands

```bash
forge install foundry-rs/forge-std --no-commit
forge test
forge script script/Deploy.s.sol:Deploy --rpc-url $FUJI_RPC_URL --broadcast
```