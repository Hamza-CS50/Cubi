import { useState } from 'react';
import { Check, Fingerprint, KeyRound, ShieldAlert, X } from 'lucide-react';
import type { GuardianPasskey, PendingHitlTx } from '../types/aegis';
import { shortenAddress, signWithP256Enclave } from '../lib/crypto';

interface HitlSignModalProps {
  tx: PendingHitlTx;
  guardianKeys: GuardianPasskey[];
  frozen: boolean;
  onApprove: (txId: string, signatureHex: string, signerLabel: string) => void;
  onReject: (txId: string, signerLabel: string) => void;
  onClose: () => void;
}

export function HitlSignModal({
  tx,
  guardianKeys,
  frozen,
  onApprove,
  onReject,
  onClose,
}: HitlSignModalProps) {
  const [selectedKeyId, setSelectedKeyId] = useState(guardianKeys[0]?.id ?? '');
  const [signing, setSigning] = useState(false);
  const [signaturePreview, setSignaturePreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeKey =
    guardianKeys.find((k) => k.id === selectedKeyId) ?? guardianKeys[0];

  const handleSignAndExecute = async () => {
    if (frozen) {
      setError('Cannot execute while vault is frozen. Unfreeze first.');
      return;
    }
    if (!activeKey) {
      setError('Register a Guardian P-256 passkey in Policies before signing.');
      return;
    }
    setError(null);
    setSigning(true);
    try {
      const result = await signWithP256Enclave(tx.approvalHash);
      setSignaturePreview(result.signatureHex);
      await new Promise((resolve) => setTimeout(resolve, 260));
      onApprove(tx.id, result.signatureHex, activeKey.label);
    } catch {
      setError('Signature generation failed. Retry using an active Guardian key.');
      setSigning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hitl-modal-title"
    >
      <div className="w-full max-w-xl rounded-lg border border-[#2C3849] bg-[#111720] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1F2937] px-6 py-5">
          <div>
            <p className="text-xs text-[#F59E0B] font-medium">
              Human-in-the-Loop Approval Required
            </p>
            <h2
              id="hitl-modal-title"
              className="mt-1 font-display text-lg font-semibold text-[#F1F5F9]"
            >
              {tx.summary}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close approval dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#161E2A] hover:text-[#F1F5F9]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-5 space-y-5 max-h-[65vh] overflow-y-auto">
          {frozen && (
            <div className="flex items-start gap-2.5 rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#FCA5A5]">
              <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                This vault is frozen by the emergency circuit breaker. Execution is blocked until unfrozen.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 border-b border-[#1F2937] pb-4 text-sm">
            <div>
              <div className="text-xs text-[#64748B]">Outflow Value</div>
              <div className="mt-1 font-mono font-semibold text-[#F1F5F9] tabular-nums">
                {tx.totalAssetAmount.toLocaleString()} {tx.primaryAsset}
              </div>
              <div className="text-xs text-[#94A3B8] tabular-nums">
                ${tx.totalUsdValue.toLocaleString()} est.
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Proposed By</div>
              <div className="mt-1 font-medium text-[#F1F5F9]">
                {tx.submittedBy}
              </div>
              <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
                Nonce #{tx.nonce} · {tx.calls.length} call{tx.calls.length > 1 ? 's' : ''}
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-[#94A3B8] mb-2">
              Approval Hash Binding (Single-Use)
            </div>
            <div className="rounded-md border border-[#1F2937] bg-[#0B0F14] px-3.5 py-2.5 font-mono text-xs text-[#CBD5E1] break-all">
              {tx.approvalHash}
            </div>
            <p className="mt-1.5 text-xs text-[#64748B]">
              Bound to account, calldata, and nonce #{tx.nonce}. Deleted from approvedTxHashes immediately upon execution to prevent replay attacks.
            </p>
          </div>

          <div>
            <div className="text-xs font-medium text-[#94A3B8] mb-2">
              Batch Sub-Calls ({tx.calls.length})
            </div>
            <div className="divide-y divide-[#1F2937] rounded-md border border-[#1F2937] bg-[#0B0F14]">
              {tx.calls.map((call, idx) => (
                <div
                  key={call.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#F1F5F9] truncate">
                      {idx + 1}. {call.contractName || shortenAddress(call.target, 5)}
                    </div>
                    <div className="font-mono text-[#64748B] truncate">
                      {call.selector} · {call.functionSignature}
                    </div>
                  </div>
                  <div className="font-mono font-medium text-[#F1F5F9] whitespace-nowrap tabular-nums">
                    {call.amount.toLocaleString()} {call.asset}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="guardian-key-select"
              className="flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] mb-2"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Guardian P-256 Signer
            </label>
            <select
              id="guardian-key-select"
              value={selectedKeyId}
              onChange={(e) => setSelectedKeyId(e.target.value)}
              className="w-full h-10 rounded-md border border-[#2C3849] bg-[#0B0F14] px-3 text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            >
              {guardianKeys.map((key) => (
                <option key={key.id} value={key.id}>
                  {key.label} ({key.credentialType})
                </option>
              ))}
            </select>
          </div>

          {signaturePreview && (
            <div className="flex items-center gap-2 rounded-md border border-[#16A34A]/40 bg-[#16A34A]/10 px-3.5 py-2.5 text-xs text-[#86EFAC] font-mono">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                P-256 signature verified: {signaturePreview.slice(0, 32)}...
              </span>
            </div>
          )}

          {error && (
            <p className="text-xs text-[#FCA5A5]" role="alert">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2937] px-6 py-4">
          <button
            type="button"
            disabled={signing}
            onClick={() => onReject(tx.id, activeKey?.label ?? 'Guardian')}
            className="h-10 px-4 rounded-md border border-[#2C3849] text-sm font-medium text-[#FCA5A5] hover:bg-[#DC2626]/10 hover:border-[#DC2626]/40 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            Veto & Invalidate
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={signing}
              onClick={onClose}
              className="h-10 px-4 rounded-md text-sm font-medium text-[#94A3B8] hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={signing || frozen}
              onClick={handleSignAndExecute}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-[#3B82F6] px-4 text-sm font-medium text-white hover:bg-[#2563EB] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              {signing ? 'Signing P-256...' : 'Sign & Execute'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
