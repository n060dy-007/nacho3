"use client";

import { estimateMonthlyCost, type ModelComparison, type PersonalRankedModel } from "@/lib/scoring";
import { control, fmtCtx, fmtUsd } from "./formatters";

type Props = {
  activeHeading: string;
  comparePool: PersonalRankedModel[];
  effectiveA: PersonalRankedModel;
  effectiveB: PersonalRankedModel;
  comparison: ModelComparison;
  monthlyMillions: number;
  onSelectA: (id: string) => void;
  onSelectB: (id: string) => void;
  onPresetBestOpen: () => void;
  onSwap: () => void;
  onChangeMonthly: (millions: number) => void;
};

export default function ModelComparePanel({
  activeHeading,
  comparePool,
  effectiveA,
  effectiveB,
  comparison,
  monthlyMillions,
  onSelectA,
  onSelectB,
  onPresetBestOpen,
  onSwap,
  onChangeMonthly,
}: Props) {
  const costA = estimateMonthlyCost(effectiveA.blendedPrice, monthlyMillions);
  const costB = estimateMonthlyCost(effectiveB.blendedPrice, monthlyMillions);
  const cheaper = costA < costB ? effectiveA : effectiveB;
  const diff = Math.abs(costA - costB);

  return (
    <section id="compare" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">4. Head-to-head comparison &amp; monthly cost</h2>
          <p className="text-sm text-muted">
            Inspect why one model beats another under <strong className="text-ink">{activeHeading}</strong> and what
            your monthly token spend looks like.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={onPresetBestOpen}
            className="h-8 cursor-pointer rounded-md bg-card px-2.5 text-muted shadow-border hover:text-ink"
          >
            #1 vs best open
          </button>
          <button
            type="button"
            onClick={onSwap}
            className="h-8 cursor-pointer rounded-md bg-card px-2.5 text-muted shadow-border hover:text-ink"
          >
            Swap A / B
          </button>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 max-w-full items-center gap-2 text-xs">
          <label htmlFor="compare-model-a" className="shrink-0 text-quiet">
            Model A:
          </label>
          <select
            id="compare-model-a"
            value={effectiveA.id}
            onChange={(e) => onSelectA(e.target.value)}
            className={`${control} min-w-0 max-w-full`}
          >
            {comparePool.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.personalRank} {m.name} ({m.personalScore.toFixed(1)})
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-2 text-xs">
          <label htmlFor="compare-model-b" className="shrink-0 text-quiet">
            Model B:
          </label>
          <select
            id="compare-model-b"
            value={effectiveB.id}
            onChange={(e) => onSelectB(e.target.value)}
            className={`${control} min-w-0 max-w-full`}
          >
            {comparePool.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.personalRank} {m.name} ({m.personalScore.toFixed(1)})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
          <div className="flex items-baseline justify-between gap-2 border-b border-line pb-3">
            <h3 className="font-semibold">Weighted score breakdown</h3>
            <span
              className={`text-xs font-semibold tabular-nums ${
                comparison.scoreDiff > 0 ? "text-accent" : comparison.scoreDiff < 0 ? "text-warn" : "text-quiet"
              }`}
            >
              {comparison.scoreDiff >= 0 ? "+" : ""}
              {comparison.scoreDiff.toFixed(2)} pts ({effectiveA.name} vs {effectiveB.name})
            </span>
          </div>

          {comparison.swings.length === 0 ? (
            <p className="mt-4 text-xs text-quiet">Raise at least one weight slider to compare test swings.</p>
          ) : (
            <div className="mt-4 space-y-2.5 text-xs">
              {comparison.swings.map((s) => {
                const maxAbs = Math.max(...comparison.swings.map((item) => Math.abs(item.weightedSwing)), 0.5);
                const pctWidth = Math.min(100, Math.round((Math.abs(s.weightedSwing) / maxAbs) * 100));
                return (
                  <div key={s.benchmarkId} className="grid grid-cols-[110px_1fr_72px] items-center gap-3">
                    <div>
                      <div className="font-medium text-ink">{s.short}</div>
                      <div className="text-[11px] tabular-nums text-quiet">
                        {s.scoreA !== null ? s.scoreA.toFixed(1) : "-"} vs{" "}
                        {s.scoreB !== null ? s.scoreB.toFixed(1) : "-"} ({Math.round(s.share * 100)}%)
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-track" aria-hidden>
                      <div
                        className={`h-1.5 rounded-full ${s.weightedSwing >= 0 ? "bg-accent" : "bg-warn"}`}
                        style={{ width: `${pctWidth}%` }}
                      />
                    </div>
                    <span
                      className={`text-right font-semibold tabular-nums ${
                        s.weightedSwing > 0 ? "text-accent" : s.weightedSwing < 0 ? "text-warn" : "text-quiet"
                      }`}
                    >
                      {s.weightedSwing >= 0 ? "+" : ""}
                      {s.weightedSwing.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <h3 className="font-semibold">Monthly API cost estimator</h3>
            <div className="flex items-center gap-1.5 text-xs">
              {[
                { label: "Light (2M)", v: 2 },
                { label: "Daily (15M)", v: 15 },
                { label: "Heavy (80M)", v: 80 },
              ].map((preset) => (
                <button
                  type="button"
                  key={preset.v}
                  onClick={() => onChangeMonthly(preset.v)}
                  aria-pressed={monthlyMillions === preset.v}
                  className={`cursor-pointer rounded px-2 py-1 ${
                    monthlyMillions === preset.v ? "bg-ink text-paper" : "bg-paper text-muted shadow-border hover:text-ink"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <label htmlFor="monthly-millions-input" className="text-muted">
              Blended monthly volume (millions of tokens, 3:1 in:out):
            </label>
            <input
              id="monthly-millions-input"
              type="number"
              min={0}
              step={1}
              value={monthlyMillions}
              onChange={(e) => {
                const num = Number(e.target.value);
                onChangeMonthly(Number.isFinite(num) && num >= 0 ? num : 0);
              }}
              className="h-8 w-24 rounded bg-paper px-2 text-right tabular-nums shadow-border outline-none"
            />
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
            {[effectiveA, effectiveB].map((m, idx) => {
              const monthly = estimateMonthlyCost(m.blendedPrice, monthlyMillions);
              return (
                <div key={`${idx}-${m.id}`} className="rounded-md bg-paper p-3 shadow-border">
                  <dt className="text-quiet">
                    Model {idx === 0 ? "A" : "B"}: <span className="font-semibold text-ink">{m.name}</span>
                  </dt>
                  <dd className="mt-2 text-lg font-semibold tabular-nums">{fmtUsd(monthly)} / mo</dd>
                  <dd className="mt-1 tabular-nums text-muted">
                    {fmtUsd(monthly * 12)} / yr · {fmtCtx(m.context)} ctx
                  </dd>
                </div>
              );
            })}
          </dl>

          <p className="mt-4 text-xs text-muted">
            {Math.abs(effectiveA.blendedPrice - effectiveB.blendedPrice) < 0.005
              ? `Both models cost the same at ${monthlyMillions}M tokens per month.`
              : `${cheaper.name} saves ${fmtUsd(diff)}/mo (${fmtUsd(diff * 12)}/yr) at ${monthlyMillions}M tokens/mo.`}
          </p>
        </div>
      </div>
    </section>
  );
}
