# AegisVault Implementation Roadmap

Phased 4-week plan moving from the deterministic governance dashboard in this repository to audited testnet and mainnet deployments.

## Phase 1: Smart Contracts & Security Invariants (Week 1)
- **Deliverables:** `AegisPolicyHook.sol`, `P256GuardianValidator.sol`, `PolicyLib.sol`, Foundry test suite
- **Checklist:**
  - [x] Define `preCheck()` and `postCheck()` ERC-7579 Hook interface blueprints
  - [x] Track native ETH and ERC-20 rolling 24-hour outflows
  - [x] Enforce immediate single-use deletion of `approvedTxHashes` upon execution
  - [ ] Run Foundry fuzzing and stateful invariant tests confirming `executeBatch` and `delegatecall` cannot bypass spend limits

## Phase 2: TypeScript SDK & Bundler Integration (Week 2)
- **Deliverables:** `@aegis/sdk` alpha package with strict TypeScript types
- **Checklist:**
  - [x] Draft `viem` v2 and `permissionless.js` sponsored UserOperation client blueprint
  - [x] Implement pre-flight `preCheck()` simulation and typed revert decoding
  - [ ] Add live `ApprovalQueued` event listeners to trigger Guardian alerts (webhook / email / push)

## Phase 3: Governance Dashboard & Passkeys (Week 3)
- **Deliverables:** Institutional governance UI with P-256 signing workflow
- **Checklist:**
  - [x] Build rolling 24-hour Spend Telemetry chart and 4-byte Selector Allowlist Manager
  - [x] Implement P-256 key registration and HITL approval modal (Web Crypto sandbox)
  - [x] Build searchable Audit Log with CSV export and live pending HITL queue
  - [ ] Replace local `localStorage` queue with Ponder or Envio real-time event indexer

## Phase 4: End-to-End Testing, Audit Prep & Deployment (Week 4)
- **Deliverables:** Base Sepolia / Arbitrum Sepolia deployments, SDK docs, audit handoff package
- **Checklist:**
  - [x] Simulate adversarial attacks (spend drain, batch split, unverified `approve()`, hash replay, session escalation)
  - [x] Add emergency Guardian circuit-breaker freeze/unfreeze control
  - [ ] Freeze contract specifications and hand off to external auditors
  - [ ] Deploy verified contracts and live Verifying Paymaster configuration to testnets
