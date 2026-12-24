import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AdversarialScenarioId,
  AssetSymbol,
  PreCheckResult,
  SignerRole,
  SmartAccount,
  SubCall,
  UserOpRequest,
} from '../types/aegis';
import {
  ADVERSARIAL_SCENARIOS,
  createAdversarialRequest,
  evaluatePreCheck,
} from '../lib/policyEngine';
import {
  canonicalizeSignature,
  computeFunctionSelector,
  shortenAddress,
} from '../lib/crypto';

interface SimulatorViewProps {
  account: SmartAccount;
  onCommitResult: (request: UserOpRequest, result: PreCheckResult) => void;
}

const ASSET_OPTIONS: AssetSymbol[] = ['USDC', 'ETH', 'WBTC', 'ARB'];

export function SimulatorView({ account, onCommitResult }: SimulatorViewProps) {
  const defaultEntry = account.allowlist[0];
  const [label, setLabel] = useState('Treasury Liquidity Transfer');
  const [actorRole, setActorRole] = useState<SignerRole>('session_key');
  const [calls, setCalls] = useState<SubCall[]>([
    {
      id: 'sim-1',
      target:
        defaultEntry?.address ?? '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      contractName: defaultEntry?.contractName ?? 'USDC Token (Base)',
      functionSignature: defaultEntry?.functionSignature ?? 'transfer(address,uint256)',
      selector:
        defaultEntry?.selector ?? computeFunctionSelector('transfer(address,uint256)'),
      calldata:
        defaultEntry?.selector ?? computeFunctionSelector('transfer(address,uint256)'),
      asset: 'USDC',
      amount: 12000,
    },
  ]);

  const [lastRequest, setLastRequest] = useState<UserOpRequest | null>(null);
  const [lastResult, setLastResult] = useState<PreCheckResult | null>(null);
  const [activeScenario, setActiveScenario] = useState<AdversarialScenarioId | null>(null);
  const [committedBanner, setCommittedBanner] = useState<string | null>(null);

  const addBatchSubCall = () => {
    const entry = account.allowlist[0];
    setCalls((prev) => [
      ...prev,
      {
        id: `sim-${Date.now()}`,
        target: entry?.address ?? '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        contractName: entry?.contractName ?? 'USDC Token (Base)',
        functionSignature: entry?.functionSignature ?? 'transfer(address,uint256)',
        selector:
          entry?.selector ?? computeFunctionSelector('transfer(address,uint256)'),
        calldata:
          entry?.selector ?? computeFunctionSelector('transfer(address,uint256)'),
        asset: 'USDC',
        amount: 5000,
      },
    ]);
  };

  const updateCall = (id: string, patch: Partial<SubCall>) => {
    setCalls((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        if (patch.functionSignature !== undefined) {
          const sel = computeFunctionSelector(patch.functionSignature);
          next.selector = sel;
          next.calldata = sel;
        }
        return next;
      })
    );
  };

  const removeCall = (id: string) => {
    setCalls((prev) => (prev.length > 1 ? prev.filter((c) => c.id !== id) : prev));
  };

  const runSimulation = () => {
    const normalizedCalls: SubCall[] = calls.map((c) => ({
      ...c,
      functionSignature: canonicalizeSignature(c.functionSignature),
      selector: computeFunctionSelector(c.functionSignature),
      calldata: computeFunctionSelector(c.functionSignature),
    }));

    const request: UserOpRequest = {
      label: label.trim() || 'Simulated UserOperation',
      actorLabel:
        actorRole === 'guardian_p256'
          ? account.guardianKeys[0]?.label ?? 'Guardian Key'
          : account.sessionKeys[0]?.label ?? 'Session Key Agent',
      actorRole,
      calls: normalizedCalls,
      guardianSignaturePresent: actorRole === 'guardian_p256',
      guardianSignatureValid: actorRole === 'guardian_p256',
      paymasterSponsored: true,
    };

    const result = evaluatePreCheck(account, request);
    setActiveScenario(null);
    setLastRequest(request);
    setLastResult(result);
    setCommittedBanner(null);
  };

  const runScenario = (scenarioId: AdversarialScenarioId) => {
    const request = createAdversarialRequest(account, scenarioId);
    const result = evaluatePreCheck(account, request);
    setActiveScenario(scenarioId);
    setLastRequest(request);
    setLastResult(result);
    onCommitResult(request, result);
    setCommittedBanner(
      result.status === 'REVERT'
        ? `Blocked (${result.revertCode}) and recorded in Audit Log. Estimated gas saved: $${result.estimatedGasSavedUsd.toFixed(2)}.`
        : 'Scenario evaluated and logged.'
    );
  };

  const handleCommitCurrent = () => {
    if (!lastRequest || !lastResult) return;
    onCommitResult(lastRequest, lastResult);
    if (lastResult.status === 'QUEUE_HITL') {
      setCommittedBanner('Queued in Pending HITL Approval Queue on Overview.');
    } else if (lastResult.status === 'ALLOW_EXECUTE') {
      setCommittedBanner('Executed in simulation, rolling 24h spend updated, and logged.');
    } else {
      setCommittedBanner(`Revert (${lastResult.revertCode}) logged in Audit Log.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Adversarial Test Suite */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
              Adversarial Security Scenarios
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Execute deterministic attack vectors against AegisPolicyHook.preCheck() to verify on-chain guardrails
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {ADVERSARIAL_SCENARIOS.map((scenario) => {
            const isSelected = activeScenario === scenario.id;
            return (
              <div
                key={scenario.id}
                className={`flex flex-col justify-between rounded-md border p-4 min-w-0 transition-colors ${
                  isSelected
                    ? 'border-[#3B82F6] bg-[#162030]'
                    : 'border-[#1F2937] bg-[#0E141C]'
                }`}
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F1F5F9]">
                    {scenario.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-[#94A3B8] leading-relaxed">
                    {scenario.vector}
                  </p>
                  <p className="mt-2 font-mono text-[11px] text-[#FCA5A5] break-words">
                    {scenario.expectedRevert}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Run ${scenario.title} test`}
                  onClick={() => runScenario(scenario.id)}
                  className="mt-4 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-[#2C3849] bg-[#111720] px-3 text-xs font-medium text-[#F1F5F9] hover:border-[#3B82F6] hover:bg-[#161E2A] transition-colors whitespace-nowrap"
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-[#FCA5A5]" aria-hidden="true" />
                  Run Test
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main 2-column Composer & Trace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Composer */}
        <section className="xl:col-span-7 rounded-lg border border-[#1F2937] bg-[#111720] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                UserOperation Pre-Flight Composer
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Compose single or executeBatch sub-calls and simulate before bundler submission
              </p>
            </div>
            <button
              type="button"
              onClick={addBatchSubCall}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2C3849] px-3 text-xs font-medium text-[#F1F5F9] hover:bg-[#161E2A] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Sub-Call
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="sim-label"
                className="block text-xs text-[#94A3B8] mb-1.5"
              >
                Operation Summary
              </label>
              <input
                id="sim-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full h-10 rounded-md border border-[#2C3849] bg-[#0B0F14] px-3 text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="sim-signer-role"
                className="block text-xs text-[#94A3B8] mb-1.5"
              >
                Signer Role
              </label>
              <select
                id="sim-signer-role"
                value={actorRole}
                onChange={(e) => setActorRole(e.target.value as SignerRole)}
                className="w-full h-10 rounded-md border border-[#2C3849] bg-[#0B0F14] px-3 text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="session_key">ERC-7715 Session Key</option>
                <option value="guardian_p256">Guardian P-256 Passkey</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {calls.map((call, idx) => (
              <div
                key={call.id}
                className="rounded-md border border-[#1F2937] bg-[#0E141C] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#CBD5E1]">
                    Sub-Call #{idx + 1} · Selector{' '}
                    <span className="font-mono text-[#93C5FD]">
                      {computeFunctionSelector(call.functionSignature)}
                    </span>
                  </span>
                  {calls.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeCall(call.id)}
                      aria-label={`Remove sub-call ${idx + 1}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:text-[#FCA5A5]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={`target-${call.id}`}
                      className="block text-[11px] text-[#64748B] mb-1"
                    >
                      Target Contract
                    </label>
                    <input
                      id={`target-${call.id}`}
                      type="text"
                      value={call.target}
                      onChange={(e) =>
                        updateCall(call.id, { target: e.target.value })
                      }
                      className="w-full h-9 rounded-md border border-[#2C3849] bg-[#111720] px-2.5 font-mono text-xs text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`sig-${call.id}`}
                      className="block text-[11px] text-[#64748B] mb-1"
                    >
                      Function Signature
                    </label>
                    <input
                      id={`sig-${call.id}`}
                      type="text"
                      value={call.functionSignature}
                      onChange={(e) =>
                        updateCall(call.id, {
                          functionSignature: e.target.value,
                        })
                      }
                      className="w-full h-9 rounded-md border border-[#2C3849] bg-[#111720] px-2.5 font-mono text-xs text-[#F1F5F9]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={`amt-${call.id}`}
                      className="block text-[11px] text-[#64748B] mb-1"
                    >
                      Amount
                    </label>
                    <input
                      id={`amt-${call.id}`}
                      type="number"
                      min="0"
                      step="any"
                      value={call.amount}
                      onChange={(e) =>
                        updateCall(call.id, {
                          amount: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full h-9 rounded-md border border-[#2C3849] bg-[#111720] px-2.5 font-mono text-xs text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`asset-${call.id}`}
                      className="block text-[11px] text-[#64748B] mb-1"
                    >
                      Asset
                    </label>
                    <select
                      id={`asset-${call.id}`}
                      value={call.asset}
                      onChange={(e) =>
                        updateCall(call.id, {
                          asset: e.target.value as AssetSymbol,
                        })
                      }
                      className="w-full h-9 rounded-md border border-[#2C3849] bg-[#111720] px-2.5 text-xs font-medium text-[#F1F5F9]"
                    >
                      {ASSET_OPTIONS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Quick selector presets */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                  <span>Presets:</span>
                  {account.allowlist.slice(0, 3).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() =>
                        updateCall(call.id, {
                          target: entry.address,
                          contractName: entry.contractName,
                          functionSignature: entry.functionSignature,
                          selector: entry.selector,
                        })
                      }
                      className="text-[#93C5FD] hover:underline"
                    >
                      {entry.contractName.split(' ')[0]} ({entry.selector})
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateCall(call.id, {
                        functionSignature: 'approve(address,uint256)',
                        selector: computeFunctionSelector('approve(address,uint256)'),
                      })
                    }
                    className="text-[#FCA5A5] hover:underline"
                  >
                    approve() (0x095ea7b3)
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#64748B] font-mono">
              Target Vault: {shortenAddress(account.address, 5)} · Nonce #{account.nonce}
            </span>
            <button
              type="button"
              onClick={runSimulation}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-[#3B82F6] px-5 text-sm font-medium text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Simulate preCheck()
            </button>
          </div>
        </section>

        {/* Pre-flight Trace Output */}
        <section className="xl:col-span-5 rounded-lg border border-[#1F2937] bg-[#111720] p-6">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Hook Verification Trace
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Deterministic evaluation mirroring AegisPolicyHook.sol
          </p>

          {!lastResult ? (
            <div className="mt-6 flex min-h-[280px] flex-col items-center justify-center rounded-md border border-dashed border-[#2C3849] px-6 text-center">
              <p className="text-sm font-medium text-[#F1F5F9]">
                Ready to simulate
              </p>
              <p className="mt-1 text-xs text-[#94A3B8] max-w-xs">
                Run a custom UserOperation or trigger an adversarial attack scenario to inspect step-by-step EVM hook checks.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {/* Verdict banner */}
              <div
                className={`rounded-md border px-4 py-3.5 ${
                  lastResult.status === 'ALLOW_EXECUTE'
                    ? 'border-[#16A34A]/40 bg-[#16A34A]/10'
                    : lastResult.status === 'QUEUE_HITL'
                      ? 'border-[#D97706]/40 bg-[#D97706]/10'
                      : 'border-[#DC2626]/40 bg-[#DC2626]/10'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {lastResult.status === 'ALLOW_EXECUTE' ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#86EFAC]" aria-hidden="true" />
                      <span className="text-[#DCFCE7]">Approved for Execution</span>
                    </>
                  ) : lastResult.status === 'QUEUE_HITL' ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-[#FCD34D]" aria-hidden="true" />
                      <span className="text-[#FEF3C7]">
                        Paused · Guardian HITL Required
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 text-[#FCA5A5]" aria-hidden="true" />
                      <span className="text-[#FEE2E2]">
                        Reverted · {lastResult.revertCode}
                      </span>
                    </>
                  )}
                </div>
                {lastResult.errorMessage && (
                  <p className="mt-1.5 text-xs text-[#CBD5E1]">
                    {lastResult.errorMessage}
                  </p>
                )}
              </div>

              {/* Ordered steps */}
              <ol className="divide-y divide-[#1F2937] rounded-md border border-[#1F2937] bg-[#0B0F14]">
                {lastResult.steps.map((step) => (
                  <li key={step.id} className="px-4 py-3 flex items-start gap-3">
                    <span
                      className={`mt-0.5 text-xs font-mono font-medium shrink-0 ${
                        step.outcome === 'pass'
                          ? 'text-[#86EFAC]'
                          : step.outcome === 'warn'
                            ? 'text-[#FCD34D]'
                            : 'text-[#FCA5A5]'
                      }`}
                    >
                      {step.outcome === 'pass'
                        ? 'PASS'
                        : step.outcome === 'warn'
                          ? 'HITL'
                          : 'FAIL'}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F1F5F9]">
                        {step.name}
                      </div>
                      <div className="mt-0.5 text-xs text-[#94A3B8]">
                        {step.detail}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="text-xs text-[#64748B] font-mono break-all">
                txHash: {lastResult.approvalHash}
              </div>

              {committedBanner ? (
                <div className="rounded-md border border-[#2C3849] bg-[#161E2A] px-3.5 py-2.5 text-xs text-[#E2E8F0]">
                  {committedBanner}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleCommitCurrent}
                  className="h-10 w-full rounded-md border border-[#2C3849] bg-[#161E2A] text-xs font-medium text-[#F1F5F9] hover:border-[#3B82F6] transition-colors"
                >
                  {lastResult.status === 'QUEUE_HITL'
                    ? 'Submit to Pending HITL Queue'
                    : lastResult.status === 'ALLOW_EXECUTE'
                      ? 'Execute Simulated UserOperation'
                      : 'Record Blocked Attempt in Audit Log'}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
