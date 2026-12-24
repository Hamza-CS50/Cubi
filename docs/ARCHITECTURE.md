# AegisVault Architecture

AegisVault pairs a modular Account Abstraction policy model (**ERC-4337 EntryPoint v0.7** + **ERC-7579 Modular Smart Accounts**) with an interactive governance dashboard and pre-flight simulator.

## 1. Core Enforcement Rules

1. **Rolling 24-Hour Spend Caps**
   Tracks cumulative outflow per asset (`USDC`, `ETH`, `WBTC`, `ARB`) strictly inside the trailing `[now - 24h, now]` sliding window.
2. **Contract & 4-Byte Function Selector Allowlisting**
   Every outbound call must match both an allowlisted destination contract address and an allowlisted 4-byte `keccak256` function selector (or `0x00000000` for plain native transfers).
3. **Human-in-the-Loop (HITL) Threshold Triggers**
   Any single call or aggregated `executeBatch` outflow exceeding an asset's `hitlThreshold` pauses execution and requires a P-256 signature from a registered Guardian key.

## 2. Transaction Execution Flow

```text
  [App / AI Agent]   1. Proposes Tx (UserOp)     [ @aegis/sdk (TypeScript) ]
  (ERC-7715 Key)    -------------------------->  - Simulates Hook preCheck()
                                                 - Attaches Paymaster gas
                                                             |
                                                             | 2. Submits UserOp
                                                             v
  [Guardian Signer]  4. If > HITL Threshold      [ ERC-4337 Bundler & EntryPt ]
  (Passkey/YubiKey) <--------------------------  (Base / Arbitrum / Mainnet)
                    -------------------------->              |
                     5. Signs Approval Hash                  | 3. Executes Hook
                                                             v
                                                 [ AegisPolicyHook.sol ]
                                                 [x] Circuit Breaker Active?
                                                 [x] Hash Unused (No Replay)?
                                                 [x] Caller Role Authorized?
                                                 [x] Target & Selector Allowed?
                                                 [x] Within Rolling 24h Cap?
                                                 [x] Guardian Sig Present?
```

## 3. Target Production Monorepo Blueprint

The interactive **Architecture** tab inside the app (`src/data/blueprints.ts`) contains reference source files for the production monorepo structure:

```text
aegis-vault/
├── packages/
│   ├── contracts/                      # Foundry workspace (Solidity ^0.8.24)
│   │   ├── src/
│   │   │   ├── AegisPolicyHook.sol        # Core ERC-7579 preCheck/postCheck hook
│   │   │   ├── P256GuardianValidator.sol  # On-chain WebAuthn/Passkey verifier
│   │   │   └── libraries/PolicyLib.sol    # Rolling window & selector math
│   │   ├── test/
│   │   │   ├── PolicyHook.t.sol           # Unit & fuzz tests for spend limits
│   │   │   └── Invariant.t.sol            # Stateful invariant testing
│   │   └── script/Deploy.s.sol
│   │
│   └── sdk/                            # Publishable NPM package (@aegis/sdk)
│       ├── src/
│       │   ├── client.ts                  # Smart account wrapper & Paymaster
│       │   ├── policy.ts                  # Read/write spend caps & allowlists
│       │   ├── hitl.ts                    # Guardian approval & Passkey signing
│       │   └── errors.ts                  # Typed revert decoders
│       └── package.json
│
└── apps/
    └── dashboard/                      # Governance Control Center
```

### Planned Production Stack

- **Smart Contracts:** Solidity `^0.8.24`, Foundry (`forge`, `anvil`, `cast`), ERC-7579, ERC-4337 EntryPoint v0.7, Safe7579 or ZeroDev Kernel v3
- **Client SDK (`@aegis/sdk`):** TypeScript (strict), `viem` v2, `permissionless.js` (Pimlico), ERC-7715 session key permissions
- **Relayers & Indexing:** Pimlico / Alchemy Rundler (Bundler + Verifying Paymaster), Envio / Ponder event indexer for `ApprovalQueued`
- **Biometrics:** WebAuthn (`@simplewebauthn/browser`) verified on-chain by `P256GuardianValidator.sol`

## 4. How the Local Dashboard Mirrors the Contracts

The current repository implements the deterministic hook logic in pure TypeScript so all UI flows, policy edits, and adversarial scenarios run cleanly without external RPC dependencies:

| Contract / SDK Concept | Repository Module | Behavior |
| --- | --- | --- |
| `AegisPolicyHook.preCheck()` | `src/lib/policyEngine.ts` (`evaluatePreCheck`) | Runs ordered checks: circuit breaker, replay guard, ERC-7715 authority, allowlist + selector, batch-aggregated rolling 24h cap, HITL threshold / Guardian sig |
| `PolicyLib.extractSelector()` | `src/lib/crypto.ts` (`computeFunctionSelector`, `extractSelector`) | Real Ethereum `keccak256` selector computation using `js-sha3` (strips parameter names/whitespace) |
| `approvedTxHashes` / `consumedHashes` | `src/lib/policyEngine.ts` (`executeHitlApproval`, `rejectHitlRequest`) | Immediately moves executed or vetoed approval hashes into `consumedApprovalHashes` to reject replay |
| `P256GuardianValidator` | `src/lib/crypto.ts` (`signWithP256Enclave`, `generateP256GuardianKeyPair`) | Uses browser Web Crypto `ECDSA` on NIST `P-256` (`secp256r1`) with safe fallback if subtle crypto is unavailable |
| Reference `.sol` & `@aegis/sdk` files | `src/data/blueprints.ts` | Surfaced inside the **Architecture** view with one-click copy |

## 5. Client-Side State Model

All state is stored under `localStorage` key `aegisvault_state_v1` with the following shape (`src/App.tsx`):

- `accounts: SmartAccount[]` — Policies, allowlist rules, ERC-7715 session keys, trailing spend records, pending HITL items, consumed hashes, audit log, and P-256 Guardian keys
- `activeAccountId: string` — Currently selected smart account (`vault-treasury`, `vault-ai-ops`, or `vault-reserve`)
- `completedTaskIds: string[]` — Checked milestones in the Architecture roadmap tracker

To reset the dashboard to its initial seed state, clear `aegisvault_state_v1` from browser storage and reload.
