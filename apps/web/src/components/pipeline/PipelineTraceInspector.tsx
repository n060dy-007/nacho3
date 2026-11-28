"use client";

import { useMemo } from "react";
import { inspectExpectedMatch, type PipelineRecord } from "@/lib/pipeline";
import { fmtCost, fmtMs } from "./formatters";

type Props = {
  selectedRecord: PipelineRecord;
  compareMode: boolean;
  compareSiblings: PipelineRecord[];
  copiedSha: boolean;
  onSetCompareMode: (compare: boolean) => void;
  onCopySha: (sha: string) => void;
};

function HighlightedOutput({ record }: { record: PipelineRecord }) {
  const diff = useMemo(() => inspectExpectedMatch(record), [record]);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-quiet">Expected vs actual diff</span>
        {diff.checks.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {diff.checks.map((c) => (
              <span
                key={c.label}
                className={`rounded px-1.5 py-0.5 font-mono shadow-border ${
                  c.matched ? "bg-paper text-accent" : "bg-paper text-error"
                }`}
              >
                {c.matched ? "+" : "-"} {c.label}
              </span>
            ))}
          </div>
        )}
      </div>

      <pre className="mt-1.5 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-ink shadow-border">
        {diff.segments.map((seg, i) =>
          seg.matched ? (
            <mark key={i} className="rounded bg-accent/20 px-0.5 text-ink">
              {seg.text}
            </mark>
          ) : (
            <span key={i}>{seg.text}</span>
          ),
        )}
      </pre>
    </div>
  );
}

export default function PipelineTraceInspector({
  selectedRecord,
  compareMode,
  compareSiblings,
  copiedSha,
  onSetCompareMode,
  onCopySha,
}: Props) {
  return (
    <section id="inspector" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">4. Input -&gt; Output trace inspector</h2>
          <p className="text-sm text-muted">
            Inspect the exact prompt hash, deterministic grading rule, stage latency split, and expected vs actual
            output for <strong className="text-ink">{selectedRecord.task_id}</strong>.
          </p>
        </div>
        <div
          className="inline-flex rounded-md bg-card p-1 text-xs shadow-border"
          role="group"
          aria-label="Inspector mode"
        >
          <button
            type="button"
            onClick={() => onSetCompareMode(false)}
            aria-pressed={!compareMode}
            className={`cursor-pointer rounded px-3 py-1 ${!compareMode ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
          >
            Single trace
          </button>
          <button
            type="button"
            onClick={() => onSetCompareMode(true)}
            aria-pressed={compareMode}
            className={`cursor-pointer rounded px-3 py-1 ${compareMode ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
          >
            Compare all models ({compareSiblings.length})
          </button>
        </div>
      </div>

      {!compareMode ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <article className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-xs">
              <span className="font-semibold text-ink">
                Input: {selectedRecord.task_id} ({selectedRecord.benchmark_id})
              </span>
              <span className="text-quiet">
                temp={selectedRecord.temperature} · seed={selectedRecord.seed}
              </span>
            </div>

            {selectedRecord.prompt_sha256 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded bg-paper px-3 py-2 text-[11px] shadow-border">
                <span className="min-w-0 truncate text-muted">
                  SHA-256: <code className="text-ink">{selectedRecord.prompt_sha256}</code>
                </span>
                <button
                  type="button"
                  onClick={() => onCopySha(selectedRecord.prompt_sha256)}
                  className="shrink-0 cursor-pointer text-accent hover:underline"
                >
                  {copiedSha ? "Copied" : "Copy hash"}
                </button>
              </div>
            )}

            {selectedRecord.system && (
              <div className="mt-4">
                <div className="text-xs font-semibold text-quiet">System instruction</div>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-muted shadow-border">
                  {selectedRecord.system}
                </pre>
              </div>
            )}

            <div className="mt-4">
              <div className="text-xs font-semibold text-quiet">Prompt</div>
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-ink shadow-border">
                {selectedRecord.prompt}
              </pre>
            </div>

            <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-quiet">Grader type</dt>
                <dd className="font-medium text-ink">{selectedRecord.grader}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-quiet">Expected criteria</dt>
                <dd className="min-w-0 break-all text-right text-muted">{selectedRecord.expected || "(none)"}</dd>
              </div>
            </dl>
          </article>

          <article className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-xs">
              <div>
                <span className="font-semibold text-ink">{selectedRecord.model_name}</span>
                <span className="ml-2 text-quiet">{selectedRecord.model_version}</span>
              </div>
              <span
                className={`rounded px-2 py-0.5 font-semibold ${
                  selectedRecord.status === "error"
                    ? "bg-warn text-paper"
                    : selectedRecord.passed
                      ? "bg-accent text-paper"
                      : "bg-error text-paper"
                }`}
              >
                {selectedRecord.status === "error" ? "ERROR" : selectedRecord.passed ? "PASS" : "FAIL"}
              </span>
            </div>

            {selectedRecord.status === "error" && (
              <div role="alert" className="mt-3 rounded border border-warn/40 bg-paper px-3 py-2 text-xs text-warn">
                Provider call errored cleanly without aborting the suite. Verify API key, endpoint URL, or retry cap.
              </div>
            )}

            <div className="mt-3 rounded bg-paper px-3 py-2 text-xs shadow-border">
              <span className="font-semibold text-ink">Grader verdict: </span>
              <span className={selectedRecord.passed ? "text-accent" : "text-error"}>{selectedRecord.reason}</span>
            </div>

            <div className="mt-2 rounded bg-paper px-3 py-2 text-xs shadow-border">
              <span className="font-semibold text-ink">Style signals: </span>
              {selectedRecord.style_signals.total_hits === 0 ? (
                <span className="text-accent">Clean phrasing (0 signals, penalty 0/100)</span>
              ) : (
                <span className="text-warn">
                  Penalty {selectedRecord.style_signals.penalty}/100 ({selectedRecord.style_signals.flags.join(", ")})
                </span>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded bg-paper p-2.5 shadow-border">
                <dt className="text-[11px] text-quiet">Stage latency</dt>
                <dd className="mt-1 font-semibold tabular-nums">{fmtMs(selectedRecord.latency_ms)}</dd>
                <dd className="text-[11px] tabular-nums text-muted">
                  {selectedRecord.stages.preprocess_ms.toFixed(1)} +{" "}
                  {selectedRecord.stages.inference_ms.toFixed(0)} + {selectedRecord.stages.grade_ms.toFixed(1)} ms
                </dd>
              </div>
              <div className="rounded bg-paper p-2.5 shadow-border">
                <dt className="text-[11px] text-quiet">Tokens &amp; speed</dt>
                <dd className="mt-1 font-semibold tabular-nums">
                  {selectedRecord.input_tokens} -&gt; {selectedRecord.output_tokens}
                </dd>
                <dd className="text-[11px] tabular-nums text-muted">{selectedRecord.tokens_per_sec.toFixed(1)} tok/s</dd>
              </div>
              <div className="rounded bg-paper p-2.5 shadow-border">
                <dt className="text-[11px] text-quiet">Run cost</dt>
                <dd className="mt-1 font-semibold tabular-nums">{fmtCost(selectedRecord.cost_usd)}</dd>
                <dd className="text-[11px] text-muted">{selectedRecord.provider}</dd>
              </div>
            </dl>

            <HighlightedOutput record={selectedRecord} />
          </article>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-[10px] bg-card p-4 shadow-border">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink">
                Shared input prompt: {selectedRecord.task_id} ({selectedRecord.benchmark_id})
              </span>
              <span className="text-quiet">
                Grader: {selectedRecord.grader} · Expected: {selectedRecord.expected}
              </span>
            </div>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-ink shadow-border">
              {selectedRecord.prompt}
            </pre>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {compareSiblings.map((item) => {
              const itemDiff = inspectExpectedMatch(item);
              return (
                <article key={item.id} className="flex min-w-0 flex-col rounded-[10px] bg-card p-4 shadow-border">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">{item.model_name}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        item.status === "error"
                          ? "bg-warn text-paper"
                          : item.passed
                            ? "bg-accent text-paper"
                            : "bg-error text-paper"
                      }`}
                    >
                      {item.status === "error" ? "ERROR" : item.passed ? "PASS" : "FAIL"}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] tabular-nums text-quiet">
                    {fmtMs(item.latency_ms)} · {item.tokens_per_sec.toFixed(0)} t/s · {fmtCost(item.cost_usd)} ·{" "}
                    {item.style_signals.penalty} style pts · {item.reason}
                  </div>
                  {itemDiff.checks.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
                      {itemDiff.checks.map((c) => (
                        <span
                          key={c.label}
                          className={`rounded px-1.5 py-0.5 font-mono shadow-border ${
                            c.matched ? "bg-paper text-accent" : "bg-paper text-error"
                          }`}
                        >
                          {c.matched ? "+" : "-"} {c.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <pre className="mt-2 max-h-48 flex-1 overflow-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-ink shadow-border">
                    {itemDiff.segments.map((seg, i) =>
                      seg.matched ? (
                        <mark key={i} className="rounded bg-accent/20 px-0.5 text-ink">
                          {seg.text}
                        </mark>
                      ) : (
                        <span key={i}>{seg.text}</span>
                      ),
                    )}
                  </pre>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
