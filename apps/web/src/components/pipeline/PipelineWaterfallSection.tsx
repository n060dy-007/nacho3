"use client";

import type { PipelineRecord } from "@/lib/pipeline";
import { control, fmtCost, fmtMs, type StatusFilter } from "./formatters";

type Props = {
  totalRecordsCount: number;
  errorRunsCount: number;
  filtered: PipelineRecord[];
  maxFilteredLatency: number;
  selectedId: string | null;
  priorityTierByBench: Map<string, "P1" | "P2" | "P3">;
  query: string;
  onQueryChange: (q: string) => void;
  modelFilter: string;
  onModelFilterChange: (id: string) => void;
  modelOptions: { id: string; name: string }[];
  benchFilter: string;
  onBenchFilterChange: (b: string) => void;
  benchmarkOptions: string[];
  statusFilter: StatusFilter;
  onStatusFilterChange: (st: StatusFilter) => void;
  onSelectRecord: (recordId: string, idx: number) => void;
};

export default function PipelineWaterfallSection({
  totalRecordsCount,
  errorRunsCount,
  filtered,
  maxFilteredLatency,
  selectedId,
  priorityTierByBench,
  query,
  onQueryChange,
  modelFilter,
  onModelFilterChange,
  modelOptions,
  benchFilter,
  onBenchFilterChange,
  benchmarkOptions,
  statusFilter,
  onStatusFilterChange,
  onSelectRecord,
}: Props) {
  return (
    <section id="waterfall" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">3. Trace latency waterfall</h2>
          <p className="text-sm text-muted">
            Filter by model, benchmark, verdict, or text. Click any bar to inspect the exact prompt and output.
          </p>
        </div>
        <span className="text-xs text-quiet">
          Showing {filtered.length} of {totalRecordsCount} traces
        </span>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search task ID, prompt, output, or grader reason"
          aria-label="Search pipeline traces"
          className={`${control} w-full sm:w-72`}
        />
        <select
          value={modelFilter}
          onChange={(e) => onModelFilterChange(e.target.value)}
          aria-label="Filter traces by model"
          className={control}
        >
          <option value="all">All models</option>
          {modelOptions.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          value={benchFilter}
          onChange={(e) => onBenchFilterChange(e.target.value)}
          aria-label="Filter traces by benchmark"
          className={control}
        >
          <option value="all">All benchmarks</option>
          {benchmarkOptions.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <div
          className="inline-flex rounded-md bg-card p-1 text-sm shadow-border"
          role="group"
          aria-label="Filter by status"
        >
          {(["all", "passed", "failed", ...(errorRunsCount > 0 ? (["error"] as const) : []), "flagged"] as StatusFilter[]).map(
            (st) => (
              <button
                type="button"
                key={st}
                onClick={() => onStatusFilterChange(st)}
                aria-pressed={statusFilter === st}
                className={`cursor-pointer rounded px-3 py-1 ${
                  statusFilter === st ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                {st === "all"
                  ? "All"
                  : st === "passed"
                    ? "Passed"
                    : st === "failed"
                      ? "Failed"
                      : st === "error"
                        ? `Errors (${errorRunsCount})`
                        : "Style hits"}
              </button>
            ),
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[10px] bg-card p-8 text-center text-sm text-quiet shadow-border">
          No trace records match these filters.
        </div>
      ) : (
        <div className="divide-y divide-line rounded-[10px] bg-card shadow-border">
          {filtered.map((rec, idx) => {
            const selected = selectedId === rec.id;
            const widthPct = Math.max(4, Math.round((rec.latency_ms / maxFilteredLatency) * 100));
            const stageTotal = Math.max(rec.latency_ms, 1);
            const prePct = Math.max(1, Math.round((rec.stages.preprocess_ms / stageTotal) * 100));
            const grdPct = Math.max(1, Math.round((rec.stages.grade_ms / stageTotal) * 100));
            const infPct = Math.max(10, 100 - prePct - grdPct);
            const priorityTier = priorityTierByBench.get(rec.benchmark_id);

            return (
              <button
                type="button"
                key={rec.id}
                onClick={() => onSelectRecord(rec.id, idx)}
                aria-current={selected ? "true" : undefined}
                className={`grid w-full cursor-pointer grid-cols-1 items-center gap-2 px-3 py-2.5 text-left text-xs transition-colors hover:bg-track sm:grid-cols-[210px_1fr_180px] sm:gap-4 ${
                  selected ? "bg-track/80" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        rec.status === "error"
                          ? "bg-warn text-paper"
                          : rec.passed
                            ? "bg-accent text-paper"
                            : "bg-error text-paper"
                      }`}
                    >
                      {rec.status === "error" ? "ERR" : rec.passed ? "PASS" : "FAIL"}
                    </span>
                    <span className="truncate font-semibold text-ink">{rec.task_id}</span>
                    {priorityTier && (
                      <span className="rounded bg-paper px-1 py-0.5 text-[10px] text-accent shadow-border">
                        {priorityTier}
                      </span>
                    )}
                    {rec.style_signals.total_hits > 0 && (
                      <span className="rounded bg-paper px-1 py-0.5 text-[10px] text-warn shadow-border">
                        {rec.style_signals.total_hits} style
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-quiet">
                    {rec.model_name} · {rec.benchmark_id}
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="h-2.5 w-full rounded-full bg-paper shadow-border">
                    <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${widthPct}%` }}>
                      <div className="bg-quiet" style={{ width: `${prePct}%` }} />
                      <div className={rec.passed ? "bg-accent" : "bg-error"} style={{ width: `${infPct}%` }} />
                      <div className="bg-ink" style={{ width: `${grdPct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 tabular-nums text-muted sm:justify-end">
                  <span className="font-medium text-ink">{fmtMs(rec.latency_ms)}</span>
                  <span>{rec.tokens_per_sec.toFixed(0)} t/s</span>
                  <span>{fmtCost(rec.cost_usd)}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
