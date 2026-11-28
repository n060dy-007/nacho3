"use client";

import type { PipelineSummary } from "@/lib/pipeline";
import { fmtCost } from "./formatters";

type Props = {
  summary: PipelineSummary;
  modelFilter: string;
  onToggleModelFilter: (modelId: string) => void;
};

export default function PipelineModelsSection({ summary, modelFilter, onToggleModelFilter }: Props) {
  return (
    <section id="models" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">2. Model pipeline telemetry</h2>
          <p className="text-sm text-muted">
            Click any model row to filter the latency waterfall below. Stage split shows preprocess, inference, and
            grader share.
          </p>
        </div>
        <span className="text-xs text-quiet">{summary.byModel.length} models measured</span>
      </div>

      <div className="overflow-x-auto rounded-[10px] bg-card shadow-border">
        <table className="w-full text-[13px]">
          <thead className="border-b border-line text-left text-quiet">
            <tr>
              <th scope="col" className="px-2 py-2.5 font-normal">
                Model
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                Pass rate
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                p50 / p95
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                Tok/s
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                In / Out tok
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                Stage split
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                Style signals
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                Total $
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                $/Pass
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.byModel.map((m) => {
              const activeFilter = modelFilter === m.model_id;
              const totalStage = Math.max(m.avgPreprocessMs + m.avgInferenceMs + m.avgGradeMs, 1);
              const preW = Math.max(2, Math.round((m.avgPreprocessMs / totalStage) * 100));
              const grdW = Math.max(2, Math.round((m.avgGradeMs / totalStage) * 100));
              const infW = Math.max(10, 100 - preW - grdW);

              return (
                <tr
                  key={m.model_id}
                  className={`border-b border-line last:border-0 hover:bg-track ${activeFilter ? "bg-track/70" : ""}`}
                >
                  <td className="px-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleModelFilter(activeFilter ? "all" : m.model_id)}
                      className={`cursor-pointer text-left font-medium hover:underline ${
                        activeFilter ? "text-accent" : "text-ink"
                      }`}
                    >
                      {m.model_name}
                    </button>
                    <div className="text-[11px] text-quiet">{m.provider}</div>
                  </td>
                  <td className="px-2 py-2.5 tabular-nums">
                    <span className="font-semibold text-accent">{m.passRate.toFixed(0)}%</span>{" "}
                    <span className="text-xs text-muted">
                      ({m.passed}/{m.runs})
                    </span>
                    {m.errors > 0 && <div className="text-[11px] font-medium text-error">{m.errors} error</div>}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-muted">
                    {Math.round(m.p50LatencyMs)} / {Math.round(m.p95LatencyMs)} ms
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-ink">{m.avgTokensPerSec.toFixed(1)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-muted">
                    {m.totalInputTokens.toLocaleString()} / {m.totalOutputTokens.toLocaleString()}
                  </td>
                  <td className="px-2 py-2.5">
                    <div
                      className="flex h-2 w-24 overflow-hidden rounded-full bg-track"
                      title={`Pre ${m.avgPreprocessMs.toFixed(1)}ms | Inf ${m.avgInferenceMs.toFixed(0)}ms | Grade ${m.avgGradeMs.toFixed(1)}ms`}
                    >
                      <div className="bg-quiet" style={{ width: `${preW}%` }} />
                      <div className="bg-ink" style={{ width: `${infW}%` }} />
                      <div className="bg-accent" style={{ width: `${grdW}%` }} />
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">
                    <span className={m.avgStylePenalty > 0 ? "font-medium text-warn" : "text-accent"}>
                      {m.avgStylePenalty.toFixed(0)} pts
                    </span>{" "}
                    <span className="text-[11px] text-quiet">({m.cleanRunRate.toFixed(0)}%)</span>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-muted">{fmtCost(m.totalCostUsd)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-ink">
                    {m.costPerPassUsd !== null ? fmtCost(m.costPerPassUsd) : "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-card px-4 py-3 text-xs shadow-border">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span className="font-semibold text-ink">Style telemetry</span>
          <span className="text-muted">
            Clean outputs: <strong className="text-accent">{summary.cleanRunRate.toFixed(0)}%</strong>
          </span>
          <span className="text-muted">
            Avg penalty: <strong className="text-ink">{summary.avgStylePenalty.toFixed(1)}</strong>/100
          </span>
          <span className="text-quiet">
            Hits ({summary.totalStyleHits}): em-dash {summary.signalCounts.em_dashes} · buzzword{" "}
            {summary.signalCounts.buzzwords} · contrast {summary.signalCounts.binary_contrasts} · RLHF{" "}
            {summary.signalCounts.rlhf_openers}
          </span>
        </div>
        <span className="text-[11px] text-quiet">
          Measures deterministic phrasing signals only, never AI authorship probability.
        </span>
      </div>
    </section>
  );
}
