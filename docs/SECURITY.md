# Security Model & Threat Mitigations

This document outlines the on-chain enforcement invariants modeled by AegisVault, the threats tested in the built-in adversarial simulator, and the scope of this repository.

## 1. Key Mitigations

### Batch Execution Bypass
- **Threat:** An attacker splits a large drain into several small transfers inside an ERC-7579 `executeBatch` call so each individual transfer stays below a single-transaction limit.
- **Mitigation:** `preCheck()` iterates through every sub-call in the batch array, verifies every target contract and 4-byte function selector, aggregates outbound amounts per asset, and validates the combined sum against both `dailyCap` and `hitlThreshold`.

### HITL Approval Replay Attack
- **Threat:** A relayer or malicious actor resubmits a previously signed Guardian approval hash to trigger a duplicate withdrawal.
- **Mitigation:** Each approval hash binds `(account, calls, nonce)`. Immediately upon execution (or manual Guardian veto), the hash is removed from `approvedTxHashes` and recorded in `consumedHashes` (`consumedApprovalHashes` in the local engine). Any subsequent attempt reverts with `ReplayHashDetected`.

### Compromised Session Key Privilege Escalation
- **Threat:** A compromised AI agent or automated ERC-7715 session key attempts to raise its own spend cap, edit the allowlist, or unfreeze the vault.
- **Mitigation:** Session keys are strictly restricted to scoped execution calls. Any attempt to invoke policy mutation functions with a session key role reverts with `UnauthorizedPolicyMutation`. Only a registered hardware/P-256 Guardian key may update limits or toggle the circuit breaker.

### Unverified ERC-20 `approve()` Calls
- **Threat:** A compromised key calls `approve(address,uint256)` (`0x095ea7b3`) on an allowlisted token contract to grant an unlimited allowance to an attacker-controlled spender.
- **Mitigation:** Allowlisting enforces `(targetAddress, bytes4 selector)` pairs rather than bare contract addresses. Even when `USDC` is allowlisted for `transfer(address,uint256)` (`0xa9059cbb`), calling `approve()` reverts with `SelectorNotAllowlisted`.

### Emergency Circuit Breaker
- **Threat:** Active compromise detected across automated keys or downstream DeFi integrations.
- **Mitigation:** Any registered Guardian can immediately engage the freeze toggle. While frozen, all outbound UserOperations—including small transfers to allowlisted targets—revert at the first hook check with `VaultFrozen`.

## 2. Typed Revert Code Reference

| Revert Code | Trigger Condition |
| --- | --- |
| `VaultFrozen` | Emergency circuit breaker is engaged on the smart account. |
| `ReplayHashDetected` | Approval hash has already been executed or vetoed. |
| `UnauthorizedPolicyMutation` | Session key attempted to modify spend caps, allowlists, or Guardian keys. |
| `TargetNotAllowlisted` | Sub-call destination contract is absent from the allowlist. |
| `SelectorNotAllowlisted` | Destination is allowlisted, but the 4-byte `keccak256` selector is not permitted. |
| `DailySpendCapExceeded` | Single call or batch aggregate pushes trailing 24-hour outflow past `dailyCap`. |
| `HitlApprovalRequired` | Outflow exceeds `hitlThreshold` without a Guardian P-256 signature. |
| `InvalidGuardianSignature` | Provided P-256 / WebAuthn signature failed verification (or request vetoed). |
| `InvalidBatchLength` | `executeBatch` array contains zero sub-calls. |
| `InvalidAmount` | Non-finite or negative transfer amount submitted. |

## 3. Verification Coverage

Unit tests in `src/lib/policyEngine.test.ts` verify:
- Exact Ethereum `keccak256` 4-byte selector derivation (including parameter-name stripping)
- Sliding 24-hour window exclusion of records older than 24 hours
- Batch-split drain bypass rejection
- Disallowed ERC-20 `approve()` selector rejection
- Session key policy-mutation rejection
- Frozen vault blocking small allowlisted calls
- HITL approval execution, spend recording, and replay rejection

Run them with:

```bash
npx --yes tsx --test src/lib/policyEngine.test.ts
```

## 4. Production Audit Scope Notice

This repository contains the governance dashboard and deterministic simulation engine. Before deploying smart contracts (`packages/contracts/` blueprints) to production networks holding real funds:
1. Complete Foundry fuzz and stateful invariant tests for `AegisPolicyHook.sol` and `PolicyLib.sol` (including `delegatecall` blocking and ERC-20 balance-delta checks in `postCheck()`).
2. Engage an independent smart-contract security audit covering both `AegisPolicyHook.sol` and `P256GuardianValidator.sol`.
3. Verify WebAuthn `rpId`, origin validation, and user-verification (`UV`) flag handling across target hardware keys.
