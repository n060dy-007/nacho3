"use client";

import Link from "next/link";
import type { PipelineRecord, PipelineSummary } from "@/lib/pipeline";
import { STAGE_LABELS, type StreamState } from "./formatters";

type Props = {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  recordsCount: number;
  summary: PipelineSummary;
  sourceLabel: string;
  isLocalOverride: boolean;
  watchUrl: string;
  onWatchUrlChange: (url: string) => void;
  streamState: StreamState;
  loadError: string | null;
  streamError: string | null;
  replaying: boolean;
  replaySpeed: 1 | 2 | 4;
  activeStage: number | null;
  boundedRecordIdx: number;
  replayPoolLength: number;
  flowRecord: PipelineRecord | null;
  stageValues: string[];
  onFileUpload: (file: File | undefined) => void;
  onDownloadJsonl: () => void;
  onDownloadResultsJson: () => void;
  onRevertToSample: () => void;
  onConnectLive: () => void;
  onDisconnectLive: () => void;
  onToggleReplay: () => void;
  onStepReplay: () => void;
  onResetReplay: () => void;
  onChangeSpeed: (sp: 1 | 2 | 4) => void;
};

export default function PipelineFlowSection({
  fileInputRef,
  recordsCount,
  summary,
  sourceLabel,
  isLocalOverride,
  watchUrl,
  onWatchUrlChange,
  streamState,
  loadError,
  streamError,
  replaying,
  replaySpeed,
  activeStage,
  boundedRecordIdx,
  replayPoolLength,
  flowRecord,
  stageValues,
  onFileUpload,
  onDownloadJsonl,
  onDownloadResultsJson,
  onRevertToSample,
  onConnectLive,
  onDisconnectLive,
  onToggleReplay,
  onStepReplay,
  onResetReplay,
  onChangeSpeed,
}: Props) {
  return (
    <section id="flow" className="mx-auto max-w-7xl scroll-mt-4 px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">1. Input-to-output pipeline flow</h2>
          <p className="text-sm text-muted">
            Track prompts, token routing, inference speed, deterministic grading, and cost across every run.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept=".jsonl,.json,.ndjson,text/plain,application/json"
            className="hidden"
            aria-label="Load run_records.jsonl file"
            onChange={(e) => {
              onFileUpload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 cursor-pointer rounded-md bg-card px-3 text-accent shadow-border hover:shadow-border-hover"
          >
            Load run_records.jsonl
          </button>
          <button
            type="button"
            onClick={onDownloadJsonl}
            className="h-9 cursor-pointer rounded-md bg-card px-3 text-ink shadow-border hover:shadow-border-hover"
          >
            Export .jsonl
          </button>
          <button
            type="button"
            onClick={onDownloadResultsJson}
            className="h-9 cursor-pointer rounded-md bg-card px-3 text-ink shadow-border hover:shadow-border-hover"
          >
            Export results.json
          </button>
          <Link
            href="/occupations"
            className="inline-flex h-9 items-center rounded-md bg-card px-3 text-muted shadow-border hover:text-ink hover:shadow-border-hover"
          >
            Score in /occupations →
          </Link>
          {isLocalOverride && (
            <button
              type="button"
              onClick={onRevertToSample}
              className="h-9 cursor-pointer rounded-md bg-card px-3 text-warn shadow-border hover:shadow-border-hover"
            >
              Revert to sample
            </button>
          )}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-card px-4 py-3 text-xs shadow-border">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{sourceLabel}</span>
          <span className="text-quiet">·</span>
          <span className="text-muted">
            {recordsCount} trace records ({summary.passedRuns} passed, {summary.failedRuns} failed
            {summary.errorRuns > 0 ? (
              <span className="font-medium text-error">, {summary.errorRuns} errors</span>
            ) : null}
            )
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="watch-url-input" className="text-quiet">
            Live runner URL:
          </label>
          <input
            id="watch-url-input"
            type="url"
            value={watchUrl}
            onChange={(e) => onWatchUrlChange(e.target.value)}
            className="h-8 w-44 rounded bg-paper px-2 text-xs tabular-nums shadow-border outline-none"
          />
          {streamState === "live" ? (
            <button
              type="button"
              onClick={onDisconnectLive}
              className="h-8 cursor-pointer rounded bg-warn px-3 font-medium text-paper"
            >
              Disconnect live
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnectLive}
              disabled={streamState === "connecting"}
              className="h-8 cursor-pointer rounded bg-accent px-3 font-semibold text-paper hover:opacity-90 disabled:opacity-50"
            >
              {streamState === "connecting" ? "Connecting..." : "Connect live"}
            </button>
          )}
        </div>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-md border border-error/40 bg-card px-3 py-2 text-xs text-error">
          {loadError}
        </div>
      )}
      {streamError && (
        <div role="alert" className="mb-4 rounded-md border border-warn/40 bg-card px-3 py-2 text-xs text-warn">
          {streamError}
        </div>
      )}

      <div className="rounded-[10px] bg-card p-4 shadow-border">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleReplay}
              aria-pressed={replaying}
              className={`h-8 cursor-pointer rounded px-3 font-semibold ${
                replaying ? "bg-warn text-paper" : "bg-ink text-paper hover:opacity-90"
              }`}
            >
              {replaying ? "Pause replay" : "Replay pipeline"}
            </button>
            <button
              type="button"
              onClick={onStepReplay}
              className="h-8 cursor-pointer rounded bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
            >
              Step
            </button>
            <button
              type="button"
              onClick={onResetReplay}
              className="h-8 cursor-pointer rounded bg-paper px-2.5 text-muted shadow-border hover:text-ink"
            >
              Reset
            </button>
            <div className="inline-flex rounded bg-paper p-0.5 shadow-border" role="group" aria-label="Replay speed">
              {([1, 2, 4] as const).map((sp) => (
                <button
                  type="button"
                  key={sp}
                  onClick={() => onChangeSpeed(sp)}
                  aria-pressed={replaySpeed === sp}
                  className={`cursor-pointer rounded px-2 py-0.5 ${
                    replaySpeed === sp ? "bg-ink text-paper" : "text-muted hover:text-ink"
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="text-muted tabular-nums" aria-live="polite">
            {activeStage !== null && flowRecord ? (
              <span>
                Replay {boundedRecordIdx + 1}/{replayPoolLength}:{" "}
                <strong className="text-ink">{flowRecord.model_name}</strong> on{" "}
                <strong className="text-ink">{flowRecord.task_id}</strong> ({STAGE_LABELS[activeStage].title})
              </span>
            ) : (
              <span>Aggregate pipeline telemetry across {summary.totalRuns} runs</span>
            )}
          </div>
        </div>

        <svg
          viewBox="0 0 960 154"
          className="h-auto w-full font-mono"
          role="img"
          aria-label="Input to output five-stage evaluation pipeline diagram"
        >
          {STAGE_LABELS.map((st, idx) => {
            const x = 10 + idx * 192;
            const y = 18;
            const w = 166;
            const h = 114;
            const isActive = activeStage === idx;
            const failedNow = isActive && idx >= 3 && flowRecord && !flowRecord.passed;
            const strokeColor = isActive ? (failedNow ? "var(--error)" : "var(--accent)") : "var(--line)";
            const strokeWidth = isActive ? 2.2 : 1.2;

            return (
              <g key={st.id}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={8}
                  fill="var(--paper)"
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                />
                <text
                  x={x + 12}
                  y={y + 24}
                  fill={isActive ? (failedNow ? "var(--error)" : "var(--accent)") : "var(--ink)"}
                  fontSize={11}
                  fontWeight="600"
                >
                  {st.title}
                </text>
                <text x={x + 12} y={y + 44} fill="var(--quiet)" fontSize={10}>
                  {st.subtitle}
                </text>
                <line x1={x + 12} x2={x + w - 12} y1={y + 58} y2={y + 58} stroke="var(--line)" />
                <text
                  x={x + 12}
                  y={y + 82}
                  fill={isActive ? "var(--ink)" : "var(--muted)"}
                  fontSize={10.5}
                  fontWeight="600"
                >
                  {stageValues[idx]}
                </text>
                {idx < STAGE_LABELS.length - 1 && (
                  <g>
                    <line
                      x1={x + w + 2}
                      y1={y + h / 2}
                      x2={x + w + 20}
                      y2={y + h / 2}
                      stroke={activeStage !== null && activeStage > idx ? "var(--accent)" : "var(--muted)"}
                      strokeWidth={1.6}
                    />
                    <polyline
                      points={`${x + w + 15},${y + h / 2 - 4} ${x + w + 21},${y + h / 2} ${x + w + 15},${y + h / 2 + 4}`}
                      fill="none"
                      stroke={activeStage !== null && activeStage > idx ? "var(--accent)" : "var(--muted)"}
                      strokeWidth={1.6}
                    />
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
