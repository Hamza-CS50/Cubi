import { useEffect, useState } from 'react';
import { Menu, Play } from 'lucide-react';
import type {
  AllowlistEntry,
  AssetSymbol,
  AuditEntry,
  PendingHitlTx,
  PreCheckResult,
  SmartAccount,
  UserOpRequest,
} from './types/aegis';
import { createSeedAccounts } from './lib/seedData';
import {
  buildPendingHitlFromCheck,
  executeHitlApproval,
  rejectHitlRequest,
} from './lib/policyEngine';
import { computeFunctionSelector, keccak256Text } from './lib/crypto';
import { ROADMAP_PHASES } from './data/blueprints';
import { Sidebar, type NavSection } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { PoliciesView } from './components/PoliciesView';
import { SimulatorView } from './components/SimulatorView';
import { AuditLogView } from './components/AuditLogView';
import { ArchitectureView } from './components/ArchitectureView';
import { HitlSignModal } from './components/HitlSignModal';

const STORAGE_KEY = 'aegisvault_state_v1';

interface PersistedState {
  accounts: SmartAccount[];
  activeAccountId: string;
  completedTaskIds: string[];
}

function getDefaultCompletedTasks(): string[] {
  return ROADMAP_PHASES.flatMap((p) =>
    p.tasks.filter((t) => t.defaultDone).map((t) => t.id)
  );
}

function loadInitialState(): PersistedState {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (
          Array.isArray(parsed.accounts) &&
          parsed.accounts.length > 0 &&
          typeof parsed.activeAccountId === 'string'
        ) {
          return {
            accounts: parsed.accounts,
            activeAccountId: parsed.activeAccountId,
            completedTaskIds: Array.isArray(parsed.completedTaskIds)
              ? parsed.completedTaskIds
              : getDefaultCompletedTasks(),
          };
        }
      }
    } catch {
      // Ignore corrupt localStorage and re-seed cleanly
    }
  }
  const accounts = createSeedAccounts();
  return {
    accounts,
    activeAccountId: accounts[0].id,
    completedTaskIds: getDefaultCompletedTasks(),
  };
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  policies: 'Policies & Allowlists',
  simulator: 'Pre-Flight Simulator',
  audit: 'Audit Log',
  architecture: 'Architecture & SDK',
};

export default function App() {
  const [initial] = useState<PersistedState>(() => loadInitialState());
  const [accounts, setAccounts] = useState<SmartAccount[]>(initial.accounts);
  const [activeAccountId, setActiveAccountId] = useState<string>(
    initial.activeAccountId
  );
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>(
    initial.completedTaskIds
  );

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reviewingHitl, setReviewingHitl] = useState<PendingHitlTx | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        accounts,
        activeAccountId,
        completedTaskIds,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage quota fallback ignored gracefully
    }
  }, [accounts, activeAccountId, completedTaskIds]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3600);
  };

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0];

  const updateActiveAccount = (updater: (account: SmartAccount) => SmartAccount) => {
    setAccounts((prev) =>
      prev.map((acct) => (acct.id === activeAccount.id ? updater(acct) : acct))
    );
  };

  const handleToggleFreeze = () => {
    const nextFrozen = !activeAccount.frozen;
    const now = Date.now();
    updateActiveAccount((acct) => {
      const entry: AuditEntry = {
        id: `aud-${now}`,
        timestamp: now,
        status: nextFrozen ? 'Vault Frozen' : 'Vault Unfrozen',
        txHash: keccak256Text(`freeze:${acct.id}:${now}`),
        actor: acct.guardianKeys[0]?.label ?? 'Hardware Guardian',
        actorRole: 'guardian_p256',
        summary: nextFrozen
          ? 'Emergency circuit breaker engaged'
          : 'Vault unfrozen by Guardian',
        target: acct.address,
        selector: computeFunctionSelector('setFrozen(address,bool)'),
        nonce: acct.nonce,
        details: nextFrozen
          ? 'All outbound UserOperations and session key calls now revert with VaultFrozen().'
          : 'Normal policy-enforced execution resumed.',
      };
      return {
        ...acct,
        frozen: nextFrozen,
        auditLog: [entry, ...acct.auditLog],
      };
    });
    showToast(
      nextFrozen
        ? 'Vault frozen. All outbound calls will revert.'
        : 'Vault unfrozen. Policy checks resumed.'
    );
  };

  const handleApproveHitl = (
    txId: string,
    signatureHex: string,
    signerLabel: string
  ) => {
    updateActiveAccount((acct) =>
      executeHitlApproval(acct, txId, signatureHex, signerLabel)
    );
    setReviewingHitl(null);
    showToast('P-256 signature verified and transaction executed.');
  };

  const handleRejectHitl = (txId: string, signerLabel: string) => {
    updateActiveAccount((acct) => rejectHitlRequest(acct, txId, signerLabel));
    setReviewingHitl(null);
    showToast('Transaction vetoed and approval hash invalidated.');
  };

  const handleUpdatePolicyCap = (
    asset: AssetSymbol,
    dailyCap: number,
    hitlThreshold: number
  ) => {
    const now = Date.now();
    updateActiveAccount((acct) => {
      const entry: AuditEntry = {
        id: `aud-cap-${now}`,
        timestamp: now,
        status: 'Policy Updated',
        txHash: keccak256Text(`cap:${asset}:${dailyCap}:${now}`),
        actor: acct.guardianKeys[0]?.label ?? 'Hardware Guardian',
        actorRole: 'guardian_p256',
        summary: `Updated ${asset} cap to ${dailyCap.toLocaleString()} (HITL ${hitlThreshold.toLocaleString()})`,
        target: acct.address,
        selector: computeFunctionSelector('setDailyCap(address,uint256)'),
        nonce: acct.nonce,
        details: 'Committed via Guardian authority. Session keys remain barred from policy mutations.',
      };
      return {
        ...acct,
        policies: {
          ...acct.policies,
          [asset]: {
            ...acct.policies[asset],
            dailyCap,
            hitlThreshold,
          },
        },
        auditLog: [entry, ...acct.auditLog],
      };
    });
    showToast(`Updated ${asset} rolling 24h cap and HITL threshold.`);
  };

  const handleAddAllowlist = (
    input: Omit<AllowlistEntry, 'id' | 'addedAt' | 'addedBy'>
  ) => {
    const now = Date.now();
    updateActiveAccount((acct) => {
      const newEntry: AllowlistEntry = {
        ...input,
        id: `al-${now}`,
        addedAt: now,
        addedBy: acct.guardianKeys[0]?.label ?? 'Hardware Guardian',
      };
      const audit: AuditEntry = {
        id: `aud-al-${now}`,
        timestamp: now,
        status: 'Policy Updated',
        txHash: keccak256Text(`allow:${input.address}:${input.selector}:${now}`),
        actor: newEntry.addedBy,
        actorRole: 'guardian_p256',
        summary: `Allowlisted ${input.contractName} (${input.selector})`,
        target: input.address,
        selector: input.selector,
        nonce: acct.nonce,
        details: `Function ${input.functionSignature} added to target selector registry.`,
      };
      return {
        ...acct,
        allowlist: [newEntry, ...acct.allowlist],
        auditLog: [audit, ...acct.auditLog],
      };
    });
    showToast(`Allowlisted ${input.contractName} (${input.selector}).`);
  };

  const handleRemoveAllowlist = (id: string) => {
    const now = Date.now();
    updateActiveAccount((acct) => {
      const removed = acct.allowlist.find((a) => a.id === id);
      if (!removed) return acct;
      const audit: AuditEntry = {
        id: `aud-rm-${now}`,
        timestamp: now,
        status: 'Policy Updated',
        txHash: keccak256Text(`rm:${removed.address}:${removed.selector}:${now}`),
        actor: acct.guardianKeys[0]?.label ?? 'Hardware Guardian',
        actorRole: 'guardian_p256',
        summary: `Removed ${removed.contractName} (${removed.selector})`,
        target: removed.address,
        selector: removed.selector,
        nonce: acct.nonce,
        details: 'Selector removed from allowlist. Future calls to this selector will revert.',
      };
      return {
        ...acct,
        allowlist: acct.allowlist.filter((a) => a.id !== id),
        auditLog: [audit, ...acct.auditLog],
      };
    });
    showToast('Removed selector from allowlist.');
  };

  const handleToggleSessionKey = (id: string) => {
    updateActiveAccount((acct) => ({
      ...acct,
      sessionKeys: acct.sessionKeys.map((sk) =>
        sk.id === id ? { ...sk, active: !sk.active } : sk
      ),
    }));
    showToast('Updated ERC-7715 session key state.');
  };

  const handleRegisterGuardianKey = (
    label: string,
    publicKeyX: string,
    publicKeyY: string,
    credentialType: 'WebAuthn Hardware' | 'P-256 Enclave'
  ) => {
    const now = Date.now();
    updateActiveAccount((acct) => ({
      ...acct,
      guardianKeys: [
        ...acct.guardianKeys,
        {
          id: `gk-${now}`,
          label,
          credentialType,
          publicKeyX,
          publicKeyY,
          registeredAt: now,
          lastSignedAt: null,
        },
      ],
    }));
    showToast(`Registered Guardian P-256 key "${label}".`);
  };

  const handleCommitSimulation = (
    request: UserOpRequest,
    result: PreCheckResult
  ) => {
    const now = Date.now();
    updateActiveAccount((acct) => {
      const firstCall = request.calls[0];
      const primaryAsset = firstCall?.asset ?? 'USDC';
      const totalAssetAmount = result.assetTotals[primaryAsset] ?? 0;

      if (result.status === 'QUEUE_HITL') {
        const queued = buildPendingHitlFromCheck(acct, request, result, now);
        const audit: AuditEntry = {
          id: `aud-q-${now}`,
          timestamp: now,
          status: 'Queued HITL',
          revertCode: 'HitlApprovalRequired',
          txHash: result.approvalHash,
          actor: request.actorLabel,
          actorRole: request.actorRole,
          summary: request.label,
          target: firstCall?.target ?? acct.address,
          selector: firstCall?.selector ?? '0x00000000',
          asset: primaryAsset,
          amount: totalAssetAmount,
          usdValue: result.totalUsdValue,
          nonce: result.nonce,
          batchSize: request.calls.length,
          details: result.errorMessage,
        };
        return {
          ...acct,
          pendingHitl: [queued, ...acct.pendingHitl],
          auditLog: [audit, ...acct.auditLog],
        };
      }

      if (result.status === 'ALLOW_EXECUTE') {
        const newSpend = request.calls.map((call, idx) => ({
          id: `sim-sp-${now}-${idx}`,
          asset: call.asset,
          amount: call.amount,
          usdValue: call.amount * (acct.policies[call.asset]?.usdPrice ?? 0),
          timestamp: now,
          txHash: result.approvalHash,
          target: call.target,
          label: request.label,
        }));
        const audit: AuditEntry = {
          id: `aud-ex-${now}`,
          timestamp: now,
          status: 'Executed',
          txHash: result.approvalHash,
          actor: request.actorLabel,
          actorRole: request.actorRole,
          summary: request.label,
          target: firstCall?.target ?? acct.address,
          selector: firstCall?.selector ?? '0x00000000',
          asset: primaryAsset,
          amount: totalAssetAmount,
          usdValue: result.totalUsdValue,
          nonce: result.nonce,
          batchSize: request.calls.length,
          details: 'Passed all AegisPolicyHook preCheck rules and executed.',
        };
        return {
          ...acct,
          nonce: Math.max(acct.nonce, result.nonce) + 1,
          consumedApprovalHashes: [
            result.approvalHash.toLowerCase(),
            ...acct.consumedApprovalHashes,
          ],
          spendRecords: [...newSpend, ...acct.spendRecords],
          auditLog: [audit, ...acct.auditLog],
        };
      }

      // REVERT
      const audit: AuditEntry = {
        id: `aud-rev-${now}`,
        timestamp: now,
        status: 'Reverted',
        revertCode: result.revertCode,
        txHash: result.approvalHash,
        actor: request.actorLabel,
        actorRole: request.actorRole,
        summary: request.label,
        target: firstCall?.target ?? acct.address,
        selector: firstCall?.selector ?? '0x00000000',
        asset: primaryAsset,
        amount: totalAssetAmount,
        usdValue: result.totalUsdValue,
        nonce: result.nonce,
        batchSize: request.calls.length,
        details: result.errorMessage,
      };
      return {
        ...acct,
        auditLog: [audit, ...acct.auditLog],
      };
    });
  };

  const handleToggleRoadmapTask = (taskId: string) => {
    setCompletedTaskIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] text-[#F1F5F9]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        accounts={accounts}
        activeAccount={activeAccount}
        onSelectAccount={setActiveAccountId}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Content Shell */}
      <div className="lg:pl-[248px] flex min-h-screen flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#1F2937] bg-[#0B0F14]/85 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#2C3849] text-[#CBD5E1] hover:bg-[#161E2A] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-[#64748B] hidden sm:inline whitespace-nowrap">
                {activeAccount.name}
              </span>
              <span className="text-[#475569] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[#F1F5F9] truncate">
                {SECTION_LABELS[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('simulator')}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Simulate UserOp
            </button>
          </div>
        </header>

        {/* Inline toast notice */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="mx-4 sm:mx-6 lg:mx-8 mt-4 rounded-md border border-[#2C3849] bg-[#161E2A] px-4 py-2.5 text-xs text-[#E2E8F0]"
          >
            {toast}
          </div>
        )}

        {/* Active View */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {activeSection === 'overview' && (
            <OverviewView
              account={activeAccount}
              onReviewHitl={setReviewingHitl}
              onToggleFreeze={handleToggleFreeze}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'policies' && (
            <PoliciesView
              account={activeAccount}
              onUpdatePolicyCap={handleUpdatePolicyCap}
              onAddAllowlist={handleAddAllowlist}
              onRemoveAllowlist={handleRemoveAllowlist}
              onToggleSessionKey={handleToggleSessionKey}
              onRegisterGuardianKey={handleRegisterGuardianKey}
            />
          )}

          {activeSection === 'simulator' && (
            <SimulatorView
              account={activeAccount}
              onCommitResult={handleCommitSimulation}
            />
          )}

          {activeSection === 'audit' && <AuditLogView account={activeAccount} />}

          {activeSection === 'architecture' && (
            <ArchitectureView
              completedTaskIds={completedTaskIds}
              onToggleTask={handleToggleRoadmapTask}
            />
          )}
        </main>
      </div>

      {/* HITL P-256 Guardian Approval Modal */}
      {reviewingHitl && (
        <HitlSignModal
          tx={reviewingHitl}
          guardianKeys={activeAccount.guardianKeys}
          frozen={activeAccount.frozen}
          onApprove={handleApproveHitl}
          onReject={handleRejectHitl}
          onClose={() => setReviewingHitl(null)}
        />
      )}
    </div>
  );
}
