# AegisVault

Policy-enforced Smart Account governance dashboard and ERC-4337 / ERC-7579 pre-flight simulator.

AegisVault demonstrates institutional, deterministic financial guardrails—preventing unauthorized drains, rogue AI agent executions, batch-split bypasses, and compromised session keys without relying on centralized backend checks.

## Features

- **Rolling 24-Hour Spend Telemetry (`Overview`)**
  Real-time cumulative USD outflow chart and per-asset cap utilization meters (`USDC`, `ETH`, `WBTC`, `ARB`) with visible Human-in-the-Loop (HITL) threshold markers.
- **Guardian HITL Approval Queue (`Overview`)**
  Transactions exceeding a configured asset threshold pause for approval and require a P-256 cryptographic signature. Approved hashes are bound to the account, call array, and nonce and immediately consumed to block replay attacks.
- **Emergency Circuit Breaker (`Overview`)**
  One-click Guardian freeze/unfreeze control that blocks all outbound UserOperations (`VaultFrozen`) until lifted.
- **Policies & 4-Byte Selector Allowlist (`Policies`)**
  Configure rolling 24-hour spend caps and HITL thresholds per asset, manage allowlisted contracts with live Ethereum `keccak256` 4-byte function selector derivation (via `js-sha3`), toggle ERC-7715 session keys, and register P-256 Guardian keys.
- **Pre-Flight Simulator & Adversarial Suite (`Simulator`)**
  Compose single calls or `executeBatch` arrays as either a Session Key or Guardian Key, inspect step-by-step `preCheck()` hook verification traces, and run five built-in attack simulations:
  1. Spend Cap Drain (`DailySpendCapExceeded`)
  2. Batch Split Bypass (`DailySpendCapExceeded`)
  3. Unverified ERC-20 `approve()` (`SelectorNotAllowlisted`)
  4. HITL Hash Replay Attack (`ReplayHashDetected`)
  5. Session Key Privilege Escalation (`UnauthorizedPolicyMutation`)
- **Searchable Audit Log (`Audit Log`)**
  Filterable execution ledger (`Executed`, `Queued HITL`, `Reverted`, `Policy Updated`) with expandable calldata/hash metadata and CSV export.
- **Monorepo Source Inspector & Roadmap (`Architecture`)**
  Interactive viewer for the reference Solidity contracts (`AegisPolicyHook.sol`, `P256GuardianValidator.sol`, `PolicyLib.sol`, `PolicyHook.t.sol`), `@aegis/sdk` TypeScript modules, and a trackable 4-week implementation roadmap.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide icons
- **Cryptography:** `js-sha3` (Ethereum `keccak256` 4-byte selectors & approval hashes), Web Crypto API (`ECDSA P-256`)
- **Persistence:** Browser `localStorage` (`aegisvault_state_v1`) with deterministic seed accounts (`Treasury Vault`, `AI Operations Wallet`, `Protocol Reserve`)
- **Testing:** Node.js built-in test runner (`node:test` + `node:assert/strict`) executed via `tsx`

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (http://localhost:3000)
npm run dev

# 3. Run unit tests for the policy engine and crypto helpers
npx --yes tsx --test src/lib/policyEngine.test.ts

# 4. Type-check
npm run lint

# 5. Build for production
npm run build
```

## Project Structure

```text
├── docs/
│   ├── ARCHITECTURE.md          # System flow, policy engine mapping, and target monorepo blueprint
│   ├── SECURITY.md              # Threat model, mitigations, and custom error reference
│   └── ROADMAP.md               # 4-week phased implementation roadmap
├── src/
│   ├── components/
│   │   ├── ArchitectureView.tsx # Execution flow diagram, source inspector, roadmap tracker
│   │   ├── AuditLogView.tsx     # Searchable, filterable ledger with CSV export
│   │   ├── HitlSignModal.tsx    # P-256 Guardian approval & veto dialog
│   │   ├── OverviewView.tsx     # 24h spend chart, asset cap meters, HITL queue, recent activity
│   │   ├── PoliciesView.tsx     # Caps, live selector allowlist, session & Guardian keys
│   │   ├── Sidebar.tsx          # Responsive navigation and smart account switcher
│   │   └── SimulatorView.tsx    # executeBatch composer, preCheck trace, adversarial suite
│   ├── data/
│   │   └── blueprints.ts        # Reference Solidity contracts, @aegis/sdk code, roadmap tasks
│   ├── lib/
│   │   ├── crypto.ts            # Real keccak256 selector derivation & Web Crypto P-256 signing
│   │   ├── policyEngine.ts      # Deterministic mirror of AegisPolicyHook.sol preCheck()
│   │   ├── policyEngine.test.ts # node:test unit tests covering core security invariants
│   │   └── seedData.ts          # Initial smart accounts, policies, queues, and audit records
│   ├── types/
│   │   └── aegis.ts             # Shared TypeScript interfaces and custom revert types
│   ├── App.tsx                  # Root state orchestration and localStorage persistence
│   ├── index.css                # Tailwind v4 theme tokens and base styles
│   └── main.tsx                 # React entry point
├── CONTRIBUTING.md              # Contribution and verification guidelines
├── index.html                   # App entry HTML and font imports
├── metadata.json                # Application metadata
├── package.json                 # Scripts and dependencies
├── tsconfig.json                # TypeScript configuration
└── vite.config.ts               # Vite configuration
```

## Environment Variables

No API keys or secrets are required to run this dashboard. `.env.example` is included only for deployment environments that inject standard platform variables.

## Sandbox Scope

This repository ships an interactive, client-side governance workbench and deterministic policy engine rather than live on-chain deployments. Transactions, P-256 assertions, and approval hash consumption are simulated locally in the browser and persisted to `localStorage`; nothing is broadcast to Base, Arbitrum, or Ethereum Mainnet. For the target production smart-contract and SDK architecture, see [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

## Documentation

- [Architecture & Target Monorepo Blueprint](./docs/ARCHITECTURE.md)
- [Security Model & Revert Reference](./docs/SECURITY.md)
- [4-Week Implementation Roadmap](./docs/ROADMAP.md)
- [Contributing Guide](./CONTRIBUTING.md)

## License

SPDX-License-Identifier: `Apache-2.0`
