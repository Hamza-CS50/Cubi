import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Fingerprint,
  Lock,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import type { AssetSymbol, PendingHitlTx, SmartAccount } from '../types/aegis';
import {
  buildHourlySpendSeries,
  getRolling24hSpend,
  getRolling24hUsdTotal,
  getTotalDailyCapUsd,
} from '../lib/policyEngine';
import { shortenHash } from '../lib/crypto';

interface OverviewViewProps {
  account: SmartAccount;
  onReviewHitl: (tx: PendingHitlTx) => void;
  onToggleFreeze: () => void;
  onNavigate: (section: 'policies' | 'simulator' | 'audit') => void;
}

const ASSET_ORDER: AssetSymbol[] = ['USDC', 'ETH', 'WBTC', 'ARB'];

function formatRelativeTime(ts: number): string {
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

export function OverviewView({
  account,
  onReviewHitl,
  onToggleFreeze,
  onNavigate,
}: OverviewViewProps) {
  const spentUsd = getRolling24hUsdTotal(account);
  const totalCapUsd = getTotalDailyCapUsd(account);
  const remainingUsd = Math.max(0, totalCapUsd - spentUsd);
  const utilizationPct =
    totalCapUsd > 0 ? Math.min(100, Math.round((spentUsd / totalCapUsd) * 100)) : 0;

  const series = buildHourlySpendSeries(account);
  const recentAudit = account.auditLog.slice(0, 5);
  const blockedCount = account.auditLog.filter((a) => a.status === 'Reverted').length;

  return (
    <div className="space-y-6">
      {/* Frozen vault banner */}
      {account.frozen && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-[#FCA5A5] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#FEE2E2]">
                Emergency Circuit Breaker Engaged
              </h2>
              <p className="mt-0.5 text-sm text-[#FCA5A5]">
                All outbound UserOperations and session key executions revert at AegisPolicyHook.preCheck() until a Guardian unfreezes this account.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleFreeze}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[#FCA5A5]/40 bg-[#DC2626] px-4 text-sm font-medium text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap shrink-0"
          >
            <Unlock className="h-4 w-4" aria-hidden="true" />
            Unfreeze Vault
          </button>
        </div>
      )}

      {/* KPI Strip: single container divided by hairlines */}
      <section
        aria-label="Vault spend summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1F2937] rounded-lg border border-[#1F2937] bg-[#111720]"
      >
        <div className="p-5">
          <div className="text-xs text-[#94A3B8]">Rolling 24h Outflow</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F1F5F9] tabular-nums">
            ${Math.round(spentUsd).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {utilizationPct}% of ${Math.round(totalCapUsd).toLocaleString()} aggregate cap
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-[#94A3B8]">Remaining 24h Allowance</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F1F5F9] tabular-nums">
            ${Math.round(remainingUsd).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {account.allowlist.length} allowlisted selectors active
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-[#94A3B8]">Pending HITL Approvals</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F1F5F9] tabular-nums">
            {account.pendingHitl.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {blockedCount} reverts blocked in history
          </div>
        </div>

        <div className="p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs text-[#94A3B8]">Circuit Breaker</div>
            <div
              className={`mt-2 text-lg font-semibold ${
                account.frozen ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'
              }`}
            >
              {account.frozen ? 'Vault Frozen' : 'Nominal'}
            </div>
          </div>
          <div className="mt-3">
            <button
              type="button"
              onClick={onToggleFreeze}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                account.frozen
                  ? 'border-[#2C3849] bg-[#161E2A] text-[#F1F5F9] hover:bg-[#1E293B]'
                  : 'border-[#DC2626]/40 text-[#FCA5A5] hover:bg-[#DC2626]/10'
              }`}
            >
              {account.frozen ? (
                <>
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  Unfreeze Vault
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Freeze Vault
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Main 2-column balanced section */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Spend Velocity & Asset Caps */}
        <section className="xl:col-span-7 flex flex-col rounded-lg border border-[#1F2937] bg-[#111720] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Rolling 24-Hour Spend Telemetry
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Cumulative USD outflow across native ETH and ERC-20 policies
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('policies')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] whitespace-nowrap"
            >
              Edit Caps
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Velocity Chart */}
          <div className="mt-5 h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={series}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="aegisSpendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#1F2937"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="hour"
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `$${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0E141C',
                    borderColor: '#2C3849',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  formatter={(value: unknown) => [
                    `$${Number(value).toLocaleString()}`,
                    'Cumulative 24h Outflow',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fill="url(#aegisSpendFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Per-Asset Rolling Caps */}
          <div className="mt-6 pt-5 border-t border-[#1F2937] space-y-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Asset Cap Utilization</span>
              <span>Vertical mark denotes HITL threshold</span>
            </div>
            {ASSET_ORDER.map((symbol) => {
              const policy = account.policies[symbol];
              const spent = getRolling24hSpend(account, symbol);
              const pct =
                policy.dailyCap > 0
                  ? Math.min(100, (spent / policy.dailyCap) * 100)
                  : 0;
              const hitlPct =
                policy.dailyCap > 0
                  ? Math.min(100, (policy.hitlThreshold / policy.dailyCap) * 100)
                  : 0;
              const barColor =
                pct >= 90
                  ? 'bg-[#DC2626]'
                  : pct >= 70
                    ? 'bg-[#D97706]'
                    : 'bg-[#3B82F6]';

              return (
                <div key={symbol}>
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                    <span className="font-medium text-[#F1F5F9]">
                      {symbol}{' '}
                      <span className="text-[#64748B] font-normal">
                        · HITL at {policy.hitlThreshold.toLocaleString()}
                      </span>
                    </span>
                    <span className="font-mono text-[#CBD5E1] tabular-nums">
                      {spent.toLocaleString(undefined, {
                        maximumFractionDigits: 3,
                      })}{' '}
                      / {policy.dailyCap.toLocaleString()} {symbol}
                    </span>
                  </div>
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#1B2430]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                    <div
                      title={`HITL Threshold: ${policy.hitlThreshold} ${symbol}`}
                      className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
                      style={{ left: `${hitlPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Pending HITL Approval Queue */}
        <section className="xl:col-span-5 flex flex-col rounded-lg border border-[#1F2937] bg-[#111720] p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Pending HITL Queue
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Paused on-chain awaiting Guardian P-256 signature
              </p>
            </div>
            <span className="font-mono text-xs text-[#F59E0B] tabular-nums">
              {account.pendingHitl.length} queued
            </span>
          </div>

          <div className="mt-5 flex-1">
            {account.pendingHitl.length === 0 ? (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-md border border-dashed border-[#2C3849] px-6 text-center">
                <p className="text-sm font-medium text-[#F1F5F9]">
                  No pending approvals
                </p>
                <p className="mt-1 max-w-xs text-xs text-[#94A3B8]">
                  High-value transactions exceeding a policy HITL threshold will queue here for hardware P-256 review.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('simulator')}
                  className="mt-4 h-9 px-4 rounded-md border border-[#2C3849] bg-[#161E2A] text-xs font-medium text-[#F1F5F9] hover:bg-[#1F2937] transition-colors whitespace-nowrap"
                >
                  Simulate High-Value UserOp
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#1F2937]">
                {account.pendingHitl.map((tx) => (
                  <article key={tx.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">
                          {tx.summary}
                        </h3>
                        <p className="mt-1 text-xs text-[#94A3B8]">
                          {tx.submittedBy} · Nonce #{tx.nonce} ·{' '}
                          {formatRelativeTime(tx.createdAt)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold text-[#F1F5F9] tabular-nums">
                          {tx.totalAssetAmount.toLocaleString()} {tx.primaryAsset}
                        </div>
                        <div className="text-xs text-[#64748B] tabular-nums">
                          ${tx.totalUsdValue.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-[#F59E0B]">{tx.reason}</p>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {shortenHash(tx.approvalHash, 10, 6)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onReviewHitl(tx)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#3B82F6] px-3.5 text-xs font-medium text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap"
                      >
                        <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
                        Review & Sign
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Recent Hook Activity Table */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720]">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[#1F2937]">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Recent Hook Activity
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] whitespace-nowrap"
          >
            View Full Audit Log
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">Action</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Selector</th>
                <th className="py-3 px-6 text-right">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937]">
              {recentAudit.map((entry) => {
                const statusColor =
                  entry.status === 'Executed'
                    ? 'text-[#86EFAC]'
                    : entry.status === 'Reverted' ||
                        entry.status === 'Vault Frozen'
                      ? 'text-[#FCA5A5]'
                      : entry.status === 'Queued HITL'
                        ? 'text-[#FCD34D]'
                        : 'text-[#93C5FD]';

                return (
                  <tr
                    key={entry.id}
                    className="h-11 hover:bg-[#161E2A]/60 transition-colors"
                  >
                    <td className="py-2.5 px-6">
                      <div className="font-medium text-[#F1F5F9]">
                        {entry.summary}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {formatRelativeTime(entry.timestamp)} · Nonce #{entry.nonce}
                      </div>
                    </td>
                    <td className={`py-2.5 px-4 text-xs font-medium ${statusColor}`}>
                      {entry.status}
                      {entry.revertCode && (
                        <div className="font-mono text-[11px] text-[#94A3B8] font-normal">
                          {entry.revertCode}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#CBD5E1]">
                      {entry.actor}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-[#94A3B8]">
                      {entry.selector}
                    </td>
                    <td className="py-2.5 px-6 text-right font-mono text-xs text-[#F1F5F9] tabular-nums whitespace-nowrap">
                      {entry.amount !== undefined && entry.asset
                        ? `${entry.amount.toLocaleString()} ${entry.asset}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
