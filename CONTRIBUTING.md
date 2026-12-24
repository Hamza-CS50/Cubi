# Contributing to AegisVault

Thanks for contributing to AegisVault. Please keep changes modular, strictly typed, and verified with the existing unit tests and build checks.

## Local Setup

```bash
npm install
npm run dev
```

The development server runs at `http://localhost:3000`.

## Before Opening a Pull Request

Run all three checks and confirm they pass:

```bash
# 1. Policy engine & crypto unit tests
npx --yes tsx --test src/lib/policyEngine.test.ts

# 2. TypeScript type-check
npm run lint

# 3. Production Vite build
npm run build
```

## Guidelines

- **Keep pure logic decoupled:** Put policy evaluation, rolling-window math, and cryptographic helpers in `src/lib/` rather than inside React components.
- **Maintain deterministic tests:** Add or update `node:test` cases in `src/lib/policyEngine.test.ts` whenever changing `evaluatePreCheck`, selector derivation, HITL replay protection, or adversarial scenarios.
- **Accessibility:** Use native interactive elements (`<button>`, `<label>`, `<select>`, `<dialog>`) with explicit accessible names and avoid color-only state indicators.
- **No secrets in source:** Never commit private keys, RPC credentials, or API keys. Keep environment variable placeholders strictly in `.env.example`.

## Adding an Adversarial Scenario

1. Add the scenario identifier to `AdversarialScenarioId` in `src/types/aegis.ts`.
2. Add metadata to `ADVERSARIAL_SCENARIOS` and payload generation to `createAdversarialRequest()` in `src/lib/policyEngine.ts`.
3. Add a deterministic assertion in `src/lib/policyEngine.test.ts` verifying the expected `status` and `revertCode`.
