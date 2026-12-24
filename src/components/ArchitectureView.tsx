import { useState } from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';
import { BLUEPRINT_FILES, ROADMAP_PHASES } from '../data/blueprints';

interface ArchitectureViewProps {
  completedTaskIds: string[];
  onToggleTask: (taskId: string) => void;
}

export function ArchitectureView({
  completedTaskIds,
  onToggleTask,
}: ArchitectureViewProps) {
  const [selectedFileId, setSelectedFileId] = useState(BLUEPRINT_FILES[0].id);
  const [copied, setCopied] = useState(false);

  const selectedFile =
    BLUEPRINT_FILES.find((f) => f.id === selectedFileId) ?? BLUEPRINT_FILES[0];

  const totalTasks = ROADMAP_PHASES.reduce((s, p) => s + p.tasks.length, 0);
  const completedCount = ROADMAP_PHASES.reduce(
    (s, p) => s + p.tasks.filter((t) => completedTaskIds.includes(t.id)).length,
    0
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* System Execution Flow Diagram */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720] p-6">
        <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
          ERC-4337 / ERC-7579 Execution Architecture
        </h2>
        <p className="mt-0.5 text-xs text-[#94A3B8]">
          Deterministic enforcement flow from session key proposal through hardware P-256 Guardian verification
        </p>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-stretch">
          {[
            {
              step: '01',
              title: 'App / AI Agent',
              detail: 'ERC-7715 session key proposes single or executeBatch UserOperation',
            },
            {
              step: '02',
              title: '@aegis/sdk Pre-Flight',
              detail: 'Simulates preCheck() off-chain and attaches Pimlico Paymaster gas',
            },
            {
              step: '03',
              title: 'Bundler & EntryPoint v0.7',
              detail: 'Routes sponsored UserOp on Base, Arbitrum, or Ethereum Mainnet',
            },
            {
              step: '04',
              title: 'AegisPolicyHook.sol',
              detail: 'Validates allowlist, 24h cap, replay guard, and P-256 Guardian sig',
            },
          ].map((node, idx) => (
            <div
              key={node.step}
              className="relative flex flex-col justify-between rounded-md border border-[#1F2937] bg-[#0E141C] p-4"
            >
              <div>
                <div className="font-mono text-xs text-[#60A5FA]">
                  Step {node.step}
                </div>
                <h3 className="mt-1 text-sm font-semibold text-[#F1F5F9]">
                  {node.title}
                </h3>
                <p className="mt-1.5 text-xs text-[#94A3B8] leading-relaxed">
                  {node.detail}
                </p>
              </div>
              {idx < 3 && (
                <ArrowRight
                  className="hidden md:block absolute -right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B] z-10 bg-[#111720] rounded-full"
                  aria-hidden="true"
                />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Monorepo Code Inspector */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#1F2937]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
              Monorepo Source Inspector
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Inspect reference contracts and TypeScript SDK modules from packages/contracts and packages/sdk
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2C3849] bg-[#161E2A] px-3 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E293B] whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#86EFAC]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy File
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* File tree */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#1F2937] bg-[#0E141C] p-3 space-y-4">
            {(['packages/contracts', 'packages/sdk'] as const).map((pkg) => (
              <div key={pkg}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#64748B]">
                  {pkg}
                </div>
                <div className="space-y-0.5">
                  {BLUEPRINT_FILES.filter((f) => f.packageName === pkg).map(
                    (file) => {
                      const active = file.id === selectedFile.id;
                      const shortName = file.path.replace(`${pkg}/`, '');
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => setSelectedFileId(file.id)}
                          className={`w-full text-left px-2.5 py-2 rounded-md font-mono text-xs transition-colors truncate ${
                            active
                              ? 'bg-[#1A2433] text-[#F1F5F9]'
                              : 'text-[#94A3B8] hover:bg-[#141C27] hover:text-[#F1F5F9]'
                          }`}
                        >
                          {shortName}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Code preview */}
          <div className="lg:col-span-8 bg-[#0B0F14] flex flex-col">
            <div className="px-5 py-3 border-b border-[#1F2937] flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-[#93C5FD]">
                {selectedFile.path}
              </span>
              <span className="text-xs text-[#64748B]">
                {selectedFile.language}
              </span>
            </div>
            <p className="px-5 py-2.5 border-b border-[#1F2937] text-xs text-[#94A3B8]">
              {selectedFile.summary}
            </p>
            <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-[#E2E8F0] max-h-[460px] overflow-y-auto">
              <code>{selectedFile.content}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* 4-Week Implementation Roadmap */}
      <section className="rounded-lg border border-[#1F2937] bg-[#111720] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
              4-Week Implementation Roadmap
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Track engineering delivery milestones across contracts, SDK, dashboard, and audit prep
            </p>
          </div>
          <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
            {completedCount} / {totalTasks} completed
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {ROADMAP_PHASES.map((phase) => (
            <div
              key={phase.id}
              className="rounded-md border border-[#1F2937] bg-[#0E141C] p-4"
            >
              <div className="text-xs text-[#60A5FA] font-medium">
                {phase.phase}
              </div>
              <h3 className="mt-1 text-sm font-semibold text-[#F1F5F9]">
                {phase.title}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Deliverables: {phase.deliverables}
              </p>

              <ul className="mt-3 space-y-2">
                {phase.tasks.map((task) => {
                  const checked = completedTaskIds.includes(task.id);
                  return (
                    <li key={task.id}>
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleTask(task.id)}
                          className="mt-0.5 h-4 w-4 rounded border-[#2C3849] bg-[#111720] accent-[#3B82F6]"
                        />
                        <span
                          className={
                            checked
                              ? 'text-[#64748B] line-through'
                              : 'text-[#CBD5E1]'
                          }
                        >
                          {task.label}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
