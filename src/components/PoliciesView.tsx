import { useState, type FormEvent } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import type {
  AllowlistEntry,
  AssetSymbol,
  SmartAccount,
} from '../types/aegis';
import {
  canonicalizeSignature,
  computeFunctionSelector,
  generateP256GuardianKeyPair,
  isValidEthAddress,
  shortenAddress,
} from '../lib/crypto';

interface PoliciesViewProps {
  account: SmartAccount;
  onUpdatePolicyCap: (
    asset: AssetSymbol,
    dailyCap: number,
    hitlThreshold: number
  ) => void;
  onAddAllowlist: (entry: Omit<AllowlistEntry, 'id' | 'addedAt' | 'addedBy'>) => void;
  onRemoveAllowlist: (id: string) => void;
  onToggleSessionKey: (id: string) => void;
  onRegisterGuardianKey: (
    label: string,
    publicKeyX: string,
    publicKeyY: string,
    credentialType: 'WebAuthn Hardware' | 'P-256 Enclave'
  ) => void;
}

const ASSET_LIST: AssetSymbol[] = ['USDC', 'ETH', 'WBTC', 'ARB'];

export function PoliciesView({
  account,
  onUpdatePolicyCap,
  onAddAllowlist,
  onRemoveAllowlist,
  onToggleSessionKey,
  onRegisterGuardianKey,
}: PoliciesViewProps) {
  const [editingAsset, setEditingAsset] = useState<AssetSymbol | null>(null);
  const [capInput, setCapInput] = useState('');
  const [hitlInput, setHitlInput] = useState('');
  const [capError, setCapError] = useState<string | null>(null);

  // Allowlist form state
  const [contractName, setContractName] = useState('');
  const [contractAddress, setContractAddress] = useState('');
  const [fnSignature, setFnSignature] = useState('mint(address,uint256)');
  const [riskLevel, setRiskLevel] = useState<'Low' | 'Medium' | 'Elevated'>('Low');
  const [allowlistError, setAllowlistError] = useState<string | null>(null);

  // Guardian key registration
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [registeringKey, setRegisteringKey] = useState(false);

  const liveSelector = computeFunctionSelector(fnSignature);
  const canonicalSig = canonicalizeSignature(fnSignature);

  const startEditCap = (symbol: AssetSymbol) => {
    const p = account.policies[symbol];
    setEditingAsset(symbol);
    setCapInput(String(p.dailyCap));
    setHitlInput(String(p.hitlThreshold));
    setCapError(null);
  };

  const saveCap = (symbol: AssetSymbol) => {
    const cap = Number(capInput);
    const hitl = Number(hitlInput);
    if (!Number.isFinite(cap) || cap <= 0) {
      setCapError('Daily cap must be greater than zero.');
      return;
    }
    if (!Number.isFinite(hitl) || hitl < 0 || hitl > cap) {
      setCapError('HITL threshold must be between 0 and the daily cap.');
      return;
    }
    onUpdatePolicyCap(symbol, cap, hitl);
    setEditingAsset(null);
    setCapError(null);
  };

  const handleAddAllowlist = (e: FormEvent) => {
    e.preventDefault();
    if (!contractName.trim()) {
      setAllowlistError('Contract label is required.');
      return;
    }
    if (!isValidEthAddress(contractAddress)) {
      setAllowlistError('Enter a valid 20-byte hex EVM address (0x...).');
      return;
    }
    if (!fnSignature.trim()) {
      setAllowlistError('Function signature is required.');
      return;
    }
    const exists = account.allowlist.some(
      (a) =>
        a.address.toLowerCase() === contractAddress.trim().toLowerCase() &&
        a.selector.toLowerCase() === liveSelector.toLowerCase()
    );
    if (exists) {
      setAllowlistError('This contract and 4-byte selector pair is already allowlisted.');
      return;
    }
    onAddAllowlist({
      contractName: contractName.trim(),
      address: contractAddress.trim(),
      functionSignature: canonicalSig,
      selector: liveSelector,
      riskLevel,
    });
    setContractName('');
    setContractAddress('');
    setFnSignature('');
    setAllowlistError(null);
  };

  const handleRegisterKey = async (e: FormEvent) => {
    e.preventDefault();
    const label = newKeyLabel.trim();
    if (!label) return;
    setRegisteringKey(true);
    try {
      const pair = await generateP256GuardianKeyPair();
      onRegisterGuardianKey(label, pair.publicKeyX, pair.publicKeyY, pair.credentialType);
      setNewKeyLabel('');
    } finally {
      setRegisteringKey(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Spend Caps & HITL Thresholds */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720]">
        <div className="px-6 py-4 border-b border-[#1F2937]">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Rolling 24-Hour Spend Caps & HITL Thresholds
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Changes apply immediately to AegisPolicyHook pre-flight simulation. Session keys cannot modify these parameters.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">Asset</th>
                <th className="py-3 px-4">Token Address</th>
                <th className="py-3 px-4 text-right">24h Spend Cap</th>
                <th className="py-3 px-4 text-right">HITL Threshold</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937]">
              {ASSET_LIST.map((symbol) => {
                const policy = account.policies[symbol];
                const isEditing = editingAsset === symbol;

                return (
                  <tr key={symbol} className="h-14">
                    <td className="py-3 px-6">
                      <div className="font-medium text-[#F1F5F9]">{symbol}</div>
                      <div className="text-xs text-[#64748B]">{policy.name}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#94A3B8]">
                      {policy.tokenAddress
                        ? shortenAddress(policy.tokenAddress, 6)
                        : 'Native Token'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isEditing ? (
                        <input
                          type="number"
                          step="any"
                          aria-label={`${symbol} daily cap`}
                          value={capInput}
                          onChange={(e) => setCapInput(e.target.value)}
                          className="w-32 h-9 rounded-md border border-[#3B82F6] bg-[#0B0F14] px-2.5 text-right font-mono text-xs text-[#F1F5F9]"
                        />
                      ) : (
                        <span className="font-mono text-[#F1F5F9] tabular-nums">
                          {policy.dailyCap.toLocaleString()} {symbol}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isEditing ? (
                        <input
                          type="number"
                          step="any"
                          aria-label={`${symbol} HITL threshold`}
                          value={hitlInput}
                          onChange={(e) => setHitlInput(e.target.value)}
                          className="w-32 h-9 rounded-md border border-[#3B82F6] bg-[#0B0F14] px-2.5 text-right font-mono text-xs text-[#F1F5F9]"
                        />
                      ) : (
                        <span className="font-mono text-[#FCD34D] tabular-nums">
                          {policy.hitlThreshold.toLocaleString()} {symbol}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveCap(symbol)}
                            className="h-8 px-3 rounded-md bg-[#3B82F6] text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAsset(null);
                              setCapError(null);
                            }}
                            className="h-8 px-2.5 rounded-md text-xs text-[#94A3B8] hover:text-[#F1F5F9] whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditCap(symbol)}
                          aria-label={`Edit ${symbol} policy`}
                          className="h-8 px-3 rounded-md border border-[#2C3849] text-xs font-medium text-[#CBD5E1] hover:bg-[#161E2A] hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {capError && (
          <p className="px-6 py-3 text-xs text-[#FCA5A5] border-t border-[#1F2937]" role="alert">
            {capError}
          </p>
        )}
      </section>

      {/* Contract & 4-Byte Selector Allowlist */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720]">
        <div className="px-6 py-4 border-b border-[#1F2937]">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Contract & 4-Byte Function Selector Allowlist
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Transactions revert if either the destination contract or exact keccak256 function selector is absent.
          </p>
        </div>

        {/* Add selector form */}
        <form
          onSubmit={handleAddAllowlist}
          className="px-6 py-5 border-b border-[#1F2937] bg-[#0E141C]"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label
                htmlFor="allow-name"
                className="block text-xs text-[#94A3B8] mb-1.5"
              >
                Contract Label
              </label>
              <input
                id="allow-name"
                type="text"
                placeholder="Compound V3 Comet"
                value={contractName}
                onChange={(e) => setContractName(e.target.value)}
                className="w-full h-10 rounded-md border border-[#2C3849] bg-[#111720] px-3 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label
                htmlFor="allow-addr"
                className="block text-xs text-[#94A3B8] mb-1.5"
              >
                Contract Address
              </label>
              <input
                id="allow-addr"
                type="text"
                placeholder="0x..."
                value={contractAddress}
                onChange={(e) => setContractAddress(e.target.value)}
                className="w-full h-10 rounded-md border border-[#2C3849] bg-[#111720] px-3 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label
                htmlFor="allow-sig"
                className="block text-xs text-[#94A3B8] mb-1.5"
              >
                ABI Function Signature
              </label>
              <input
                id="allow-sig"
                type="text"
                placeholder="mint(address,uint256)"
                value={fnSignature}
                onChange={(e) => setFnSignature(e.target.value)}
                className="w-full h-10 rounded-md border border-[#2C3849] bg-[#111720] px-3 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="allow-risk"
                  className="block text-xs text-[#94A3B8] mb-1.5"
                >
                  Risk Tier
                </label>
                <select
                  id="allow-risk"
                  value={riskLevel}
                  onChange={(e) =>
                    setRiskLevel(e.target.value as 'Low' | 'Medium' | 'Elevated')
                  }
                  className="w-full h-10 rounded-md border border-[#2C3849] bg-[#111720] px-2.5 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="Elevated">Elevated</option>
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Rule
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#64748B]">
              {fnSignature.trim() ? (
                <>
                  Derived 4-byte keccak256 selector:{' '}
                  <span className="font-mono text-[#93C5FD]">{liveSelector}</span>
                </>
              ) : (
                'Enter an ABI function signature to derive its 4-byte keccak256 selector.'
              )}
            </span>
            {allowlistError && (
              <span className="text-[#FCA5A5]" role="alert">
                {allowlistError}
              </span>
            )}
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">Contract</th>
                <th className="py-3 px-4">Address</th>
                <th className="py-3 px-4">Function Signature</th>
                <th className="py-3 px-4">Selector</th>
                <th className="py-3 px-4">Risk</th>
                <th className="py-3 px-6 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937]">
              {account.allowlist.map((entry) => (
                <tr key={entry.id} className="h-12 hover:bg-[#161E2A]/60">
                  <td className="py-2.5 px-6 font-medium text-[#F1F5F9]">
                    {entry.contractName}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-[#94A3B8]">
                    {shortenAddress(entry.address, 6)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-[#CBD5E1] max-w-[260px] truncate">
                    {entry.functionSignature}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-[#93C5FD]">
                    {entry.selector}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-xs font-medium ${
                      entry.riskLevel === 'Elevated'
                        ? 'text-[#FCA5A5]'
                        : entry.riskLevel === 'Medium'
                          ? 'text-[#FCD34D]'
                          : 'text-[#86EFAC]'
                    }`}
                  >
                    {entry.riskLevel}
                  </td>
                  <td className="py-2.5 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => onRemoveAllowlist(entry.id)}
                      aria-label={`Remove ${entry.contractName} ${entry.selector}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#DC2626]/10 hover:text-[#FCA5A5] transition-colors"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-column: ERC-7715 Session Keys & P-256 Guardian Keys */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="rounded-lg border border-[#1F2937] bg-[#111720] p-6">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            ERC-7715 Session Keys
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Delegated agent signers strictly barred from policy mutation
          </p>
          <div className="mt-4 divide-y divide-[#1F2937]">
            {account.sessionKeys.map((sk) => (
              <div
                key={sk.id}
                className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm text-[#F1F5F9]">
                    {sk.label}
                  </div>
                  <div className="mt-0.5 text-xs text-[#94A3B8]">
                    {sk.agentType} · {shortenAddress(sk.address, 5)}
                  </div>
                  <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                    Max ${sk.maxPerTxUsd.toLocaleString()}/tx · Assets:{' '}
                    {sk.allowedAssets.join(', ')} · Policy mutation: Denied
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleSessionKey(sk.id)}
                  className={`h-8 px-3 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    sk.active
                      ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#86EFAC] hover:bg-[#DC2626]/10 hover:text-[#FCA5A5] hover:border-[#DC2626]/40'
                      : 'border-[#2C3849] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {sk.active ? 'Active' : 'Revoked'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-[#1F2937] bg-[#111720] p-6">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Guardian P-256 Passkeys
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Hardware WebAuthn & enclave secp256r1 keys authorized for HITL approvals
          </p>

          <form onSubmit={handleRegisterKey} className="mt-4 flex gap-2">
            <label htmlFor="guardian-label-input" className="sr-only">
              New Guardian passkey label
            </label>
            <input
              id="guardian-label-input"
              type="text"
              placeholder="e.g., Backup YubiKey #2"
              value={newKeyLabel}
              onChange={(e) => setNewKeyLabel(e.target.value)}
              className="flex-1 h-10 rounded-md border border-[#2C3849] bg-[#0B0F14] px-3 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={registeringKey || !newKeyLabel.trim()}
              className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {registeringKey ? 'Generating...' : 'Register Key'}
            </button>
          </form>

          <div className="mt-4 divide-y divide-[#1F2937]">
            {account.guardianKeys.map((key) => (
              <div key={key.id} className="py-3.5 first:pt-2 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#F1F5F9]">
                    {key.label}
                  </span>
                  <span className="text-xs text-[#94A3B8]">
                    {key.credentialType}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#64748B] truncate">
                  Qx: {key.publicKeyX}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
