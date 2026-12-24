import {
  Activity,
  FileCode2,
  History,
  LayoutDashboard,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { SmartAccount } from '../types/aegis';
import { shortenAddress } from '../lib/crypto';

export type NavSection =
  | 'overview'
  | 'policies'
  | 'simulator'
  | 'audit'
  | 'architecture';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  accounts: SmartAccount[];
  activeAccount: SmartAccount;
  onSelectAccount: (accountId: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'policies', label: 'Policies', icon: SlidersHorizontal },
  { id: 'simulator', label: 'Simulator', icon: Activity },
  { id: 'audit', label: 'Audit Log', icon: History },
  { id: 'architecture', label: 'Architecture', icon: FileCode2 },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  accounts,
  activeAccount,
  onSelectAccount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const pendingCount = activeAccount.pendingHitl.length;

  const content = (
    <div className="flex h-full flex-col bg-[#0E141C] border-r border-[#1F2937]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-[#1F2937]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/30 text-[#60A5FA]">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="font-display text-[17px] font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap">
            AegisVault
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#161E2A] hover:text-[#F1F5F9] lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Vault selector */}
      <div className="px-4 py-4 border-b border-[#1F2937]">
        <label
          htmlFor="active-vault-select"
          className="block text-[11px] font-medium text-[#64748B] mb-2"
        >
          Smart Account
        </label>
        <select
          id="active-vault-select"
          value={activeAccount.id}
          onChange={(e) => onSelectAccount(e.target.value)}
          className="w-full h-10 rounded-md border border-[#2C3849] bg-[#111720] px-3 text-sm font-medium text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
        >
          {accounts.map((acct) => (
            <option key={acct.id} value={acct.id}>
              {acct.name}
            </option>
          ))}
        </select>
        <div className="mt-2.5 flex items-center justify-between text-xs text-[#64748B]">
          <span className="font-mono tabular-nums">
            {shortenAddress(activeAccount.address, 4)}
          </span>
          <span>{activeAccount.network}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] text-[#64748B]">
          <span>{activeAccount.implementation}</span>
          <span>EntryPoint {activeAccount.entryPointVersion}</span>
        </div>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Main navigation" className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectSection(id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center justify-between h-10 px-3 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#1A2433] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:bg-[#141C27] hover:text-[#F1F5F9]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[#60A5FA]' : 'text-[#64748B]'
                  }`}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </span>
              {id === 'overview' && pendingCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#F59E0B]">
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Guardian summary footer */}
      <div className="p-4 border-t border-[#1F2937] text-xs">
        <div className="text-[#64748B]">Enforcement Mode</div>
        <div className="mt-1 font-medium text-[#F1F5F9]">
          {activeAccount.frozen ? 'Frozen by Guardian' : 'Active Guardrails'}
        </div>
        <div className="mt-0.5 text-[#64748B] font-mono tabular-nums">
          Nonce #{activeAccount.nonce} · {activeAccount.guardianKeys.length} keys
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[248px]">
        {content}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Dismiss navigation overlay"
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
