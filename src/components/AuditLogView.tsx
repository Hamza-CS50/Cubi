import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Search } from 'lucide-react';
import type { AuditStatus, SmartAccount } from '../types/aegis';
import { shortenAddress, shortenHash } from '../lib/crypto';

interface AuditLogViewProps {
  account: SmartAccount;
}

type StatusFilter = 'All' | AuditStatus;

const FILTERS: StatusFilter[] = [
  'All',
  'Executed',
  'Queued HITL',
  'Reverted',
  'Policy Updated',
];

export function AuditLogView({ account }: AuditLogViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return account.auditLog.filter((item) => {
      if (statusFilter !== 'All' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.summary.toLowerCase().includes(q) ||
        item.actor.toLowerCase().includes(q) ||
        item.selector.toLowerCase().includes(q) ||
        item.txHash.toLowerCase().includes(q) ||
        (item.revertCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [account.auditLog, statusFilter, query]);

  const exportCsv = () => {
    const header = [
      'Timestamp',
      'Status',
      'RevertCode',
      'Summary',
      'Actor',
      'Target',
      'Selector',
      'Amount',
      'Asset',
      'Nonce',
      'TxHash',
    ];
    const rows = filtered.map((e) => [
      new Date(e.timestamp).toISOString(),
      e.status,
      e.revertCode ?? '',
      `"${e.summary.replaceAll('"', '""')}"`,
      `"${e.actor.replaceAll('"', '""')}"`,
      e.target,
      e.selector,
      e.amount ?? '',
      e.asset ?? '',
      e.nonce,
      e.txHash,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aegisvault-${account.id}-audit-log.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-[#1F2937] bg-[#111720]">
        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 px-6 py-4 border-b border-[#1F2937]">
          <div
            role="tablist"
            aria-label="Filter audit events by status"
            className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#0B0F14] border border-[#1F2937]"
          >
            {FILTERS.map((f) => {
              const active = statusFilter === f;
              return (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(f)}
                  className={`h-8 px-3 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1A2433] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search audit log"
                placeholder="Search hash, selector, actor..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full h-9 rounded-md border border-[#2C3849] bg-[#0B0F14] pl-9 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2C3849] bg-[#161E2A] px-3 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E293B] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">Timestamp</th>
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Selector</th>
                <th className="py-3 px-4 text-right">Value</th>
                <th className="py-3 px-6 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <p className="text-sm font-medium text-[#F1F5F9]">
                      No matching audit events
                    </p>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      Adjust your status filter or clear the search query to view history.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => {
                  const isExpanded = expandedId === entry.id;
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
                    <FragmentRow
                      key={entry.id}
                      entry={entry}
                      isExpanded={isExpanded}
                      statusColor={statusColor}
                      onToggle={() =>
                        setExpandedId(isExpanded ? null : entry.id)
                      }
                    />
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function FragmentRow({
  entry,
  isExpanded,
  statusColor,
  onToggle,
}: {
  entry: SmartAccount['auditLog'][number];
  isExpanded: boolean;
  statusColor: string;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className="h-12 hover:bg-[#161E2A]/60 transition-colors">
        <td className="py-3 px-6 font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap">
          {new Date(entry.timestamp).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </td>
        <td className="py-3 px-4 font-medium text-[#F1F5F9]">
          {entry.summary}
        </td>
        <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}>
          {entry.status}
        </td>
        <td className="py-3 px-4 text-xs text-[#CBD5E1]">{entry.actor}</td>
        <td className="py-3 px-4 font-mono text-xs text-[#93C5FD]">
          {entry.selector}
        </td>
        <td className="py-3 px-4 text-right font-mono text-xs text-[#F1F5F9] tabular-nums whitespace-nowrap">
          {entry.amount !== undefined && entry.asset
            ? `${entry.amount.toLocaleString()} ${entry.asset}`
            : '—'}
        </td>
        <td className="py-3 px-6 text-right">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-label={`Toggle details for ${entry.summary}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#1F2937] hover:text-[#F1F5F9]"
          >
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-[#0B0F14]">
          <td colSpan={7} className="px-6 py-4 text-xs space-y-2">
            <p className="text-[#CBD5E1]">{entry.details}</p>
            <div className="flex flex-wrap gap-x-6 gap-y-1.5 font-mono text-[#64748B]">
              <span>txHash: {shortenHash(entry.txHash, 14, 10)}</span>
              <span>target: {shortenAddress(entry.target, 8)}</span>
              <span>nonce: #{entry.nonce}</span>
              {entry.revertCode && (
                <span className="text-[#FCA5A5]">
                  revert: {entry.revertCode}
                </span>
              )}
              {entry.batchSize && entry.batchSize > 1 && (
                <span>batchSize: {entry.batchSize} calls</span>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
