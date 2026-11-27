"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  exportRecordsJsonl,
  groupRecordsByTask,
  parseRunRecordsJsonl,
  summarizePipeline,
  type PipelineRecord,
} from "@/lib/pipeline";
import {
  getActivePriorityServerSnapshot,
  getActivePrioritySnapshot,
  parseStoredPriority,
  subscribeActivePriority,
} from "@/lib/priorityStore";

type StatusFilter = "all" | "passed" | "failed" | "flagged";
type StreamState = "idle" | "connecting" | "live" | "error";

const fmtMs = (n: number) => `${Math.round(n)} ms`;
const fmtCost = (n: number) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

const STAGE_LABELS = [
  { id: 0, title: "1. Input & Prompt", subtitle: "Template + SHA-256" },
  { id: 1, title: "2. Context & Route", subtitle: "Tokens + seed" },
  { id: 2, title: "3. Model Inference", subtitle: "Latency + tok/s" },
  { id: 3, title: "4. Grader & Rules", subtitle: "Verdict + style check" },
  { id: 4, title: "5. Output & Cost", subtitle: "Score + USD spend" },
] as const;

export default function PipelineMonitor({
  initialRecords,
  initialIsSample,
  initialSuiteName,
}: {
  initialRecords: PipelineRecord[];
  initialIsSample: boolean;
  initialSuiteName: string;
}) {
  const storedPriorityRaw = useSyncExternalStore(
    subscribeActivePriority,
    getActivePrioritySnapshot,
    getActivePriorityServerSnapshot,
  );
  const activePriority = useMemo(() => {
    const parsed = parseStoredPriority(storedPriorityRaw);
    return parsed?.priority.hasSignals ? parsed.priority : null;
  }, [storedPriorityRaw]);

  const priorityTierByBench = useMemo(() => {
    const map = new Map<string, "P1" | "P2" | "P3">();
    if (!activePriority) return map;
    for (const item of activePriority.priorities) {
      map.set(item.benchmarkId, item.tier);
    }
    return map;
  }, [activePriority]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replayTimerRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const [records, setRecords] = useState<PipelineRecord[]>(initialRecords);
  const [sourceLabel, setSourceLabel] = useState<string>(
    initialIsSample ? `Sample trace: ${initialSuiteName}` : initialSuiteName,
  );
  const [isLocalOverride, setIsLocalOverride] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [watchUrl, setWatchUrl] = useState("http://127.0.0.1:8765");
  const [streamState, setStreamState] = useState<StreamState>("idle");
  const [streamError, setStreamError] = useState<string | null>(null);

  const [modelFilter, setModelFilter] = useState("all");
  const [benchFilter, setBenchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialRecords[0]?.id ?? null);
  const [compareMode, setCompareMode] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);

  const [replaying, setReplaying] = useState(false);
  const [replayCursor, setReplayCursor] = useState(0); // flat index: recordIdx * 5 + stageIdx
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 4>(2);

  // Unmount cleanup only (zero setState inside effect body).
  useEffect(() => {
    return () => {
      if (replayTimerRef.current !== null) window.clearInterval(replayTimerRef.current);
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, []);

  const summary = useMemo(() => summarizePipeline(records), [records]);
  const taskGroups = useMemo(() => groupRecordsByTask(records), [records]);

  const modelOptions = useMemo(() => summary.byModel.map((m) => ({ id: m.model_id, name: m.model_name })), [summary]);
  const benchmarkOptions = useMemo(
    () => Array.from(new Set(records.map((r) => r.benchmark_id))).sort(),
    [records],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records
      .filter((r) => modelFilter === "all" || r.model_id === modelFilter)
      .filter((r) => benchFilter === "all" || r.benchmark_id === benchFilter)
      .filter((r) => {
        if (statusFilter === "all") return true;
        if (statusFilter === "passed") return r.passed;
        if (statusFilter === "failed") return !r.passed;
        return r.style_signals.total_hits > 0;
      })
      .filter(
        (r) =>
          !q ||
          r.task_id.toLowerCase().includes(q) ||
          r.model_name.toLowerCase().includes(q) ||
          r.prompt.toLowerCase().includes(q) ||
          r.output.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q) ||
          r.benchmark_id.toLowerCase().includes(q),
      );
  }, [records, modelFilter, benchFilter, statusFilter, query]);

  const maxFilteredLatency = useMemo(
    () => Math.max(...filtered.map((r) => r.latency_ms), 1),
    [filtered],
  );

  const replayPool = filtered.length > 0 ? filtered : records;
  const boundedRecordIdx =
    replayPool.length > 0 ? Math.min(Math.floor(replayCursor / 5), replayPool.length - 1) : 0;
  const activeStage = replaying || replayCursor > 0 ? replayCursor % 5 : null;

  const selectedRecord = useMemo(
    () => filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? records[0] ?? null,
    [filtered, records, selectedId],
  );

  const flowRecord = activeStage !== null ? (replayPool[boundedRecordIdx] ?? selectedRecord) : selectedRecord;

  function stopReplayTimer() {
    if (replayTimerRef.current !== null) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setReplaying(false);
  }

  function startReplay(speedVal: 1 | 2 | 4 = replaySpeed) {
    if (replayPool.length === 0) return;
    stopReplayTimer();
    setReplaying(true);
    const intervalMs = speedVal === 4 ? 220 : speedVal === 2 ? 450 : 900;
    const totalSteps = replayPool.length * 5;
    replayTimerRef.current = window.setInterval(() => {
      setReplayCursor((prev) => {
        const next = (prev + 1) % totalSteps;
        const nextRec = replayPool[Math.floor(next / 5)];
        if (nextRec) setSelectedId(nextRec.id);
        return next;
      });
    }, intervalMs);
  }

  function stepReplay() {
    if (replayPool.length === 0) return;
    stopReplayTimer();
    const totalSteps = replayPool.length * 5;
    const next = (replayCursor + 1) % totalSteps;
    setReplayCursor(next);
    const nextRec = replayPool[Math.floor(next / 5)];
    if (nextRec) setSelectedId(nextRec.id);
  }

  function resetReplay() {
    stopReplayTimer();
    setReplayCursor(0);
    if (replayPool[0]) setSelectedId(replayPool[0].id);
  }

  function disconnectStream() {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setStreamState("idle");
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    stopReplayTimer();
    disconnectStream();
    try {
      const text = await file.text();
      const res = parseRunRecordsJsonl(text);
      if (!res.ok) {
        setLoadError(res.error);
        return;
      }
      setLoadError(null);
      setStreamError(null);
      setRecords(res.records);
      setIsLocalOverride(true);
      setSourceLabel(`Local trace: ${file.name}`);
      setModelFilter("all");
      setBenchFilter("all");
      setStatusFilter("all");
      setSelectedId(res.records[0]?.id ?? null);
      setReplayCursor(0);
    } catch {
      setLoadError("Could not read the selected file.");
    }
  }

  async function connectLiveStream() {
    const cleanBase = watchUrl.trim().replace(/\/+$/, "");
    if (!cleanBase) return;
    stopReplayTimer();
    disconnectStream();
    setStreamState("connecting");
    setStreamError(null);
    setLoadError(null);

    try {
      const resp = await fetch(`${cleanBase}/records`, { mode: "cors" });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const json = (await resp.json()) as { records?: unknown[] };
      const initialParsed = parseRunRecordsJsonl(JSON.stringify({ records: json.records ?? [] }));
      if (initialParsed.ok) {
        setRecords(initialParsed.records);
        setSelectedId(initialParsed.records[0]?.id ?? null);
      } else {
        setRecords([]);
        setSelectedId(null);
      }
      setIsLocalOverride(true);
      setSourceLabel(`Live stream: ${cleanBase}`);
      setModelFilter("all");
      setBenchFilter("all");
      setStatusFilter("all");
      setReplayCursor(0);

      const es = new EventSource(`${cleanBase}/events`);
      es.addEventListener("record", (ev) => {
        try {
          const parsedOne = parseRunRecordsJsonl((ev as MessageEvent<string>).data);
          if (!parsedOne.ok || parsedOne.records.length === 0) return;
          const incoming = parsedOne.records[0];
          setRecords((prev) => {
            if (prev.some((p) => p.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          setSelectedId((cur) => cur ?? incoming.id);
        } catch {
          // Ignore malformed event frames.
        }
      });
      es.onopen = () => {
        setStreamState("live");
        setStreamError(null);
      };
      es.onerror = () => {
        setStreamState("error");
        setStreamError("Live stream disconnected. Confirm baking-soda watch is running.");
      };
      eventSourceRef.current = es;
      setStreamState("live");
    } catch {
      setStreamState("error");
      setStreamError(
        `Could not connect to ${cleanBase}. Start it locally with: PYTHONPATH=runner python3 -m baking_soda watch --records run_records.jsonl`,
      );
    }
  }

  function revertToSample() {
    stopReplayTimer();
    disconnectStream();
    setRecords(initialRecords);
    setIsLocalOverride(false);
    setSourceLabel(`Sample trace: ${initialSuiteName}`);
    setLoadError(null);
    setStreamError(null);
    setModelFilter("all");
    setBenchFilter("all");
    setStatusFilter("all");
    setSelectedId(initialRecords[0]?.id ?? null);
    setReplayCursor(0);
  }

  function downloadFilteredJsonl() {
    const content = exportRecordsJsonl(filtered);
    const blob = new Blob([content + "\n"], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "filtered_run_records.jsonl";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copySha(sha: string) {
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // Ignore clipboard restrictions.
    }
  }

  const stageValues = useMemo(() => {
    if (flowRecord && activeStage !== null) {
      return [
        `${flowRecord.task_id} (${flowRecord.grader})`,
        `${flowRecord.input_tokens.toLocaleString()} tok · seed ${flowRecord.seed}`,
        `${flowRecord.stages.inference_ms.toFixed(0)} ms · ${flowRecord.tokens_per_sec} t/s`,
        `${flowRecord.passed ? "PASS" : "FAIL"} · ${flowRecord.style_signals.total_hits} style`,
        `${flowRecord.output_tokens} tok · ${fmtCost(flowRecord.cost_usd)}`,
      ];
    }
    return [
      `${summary.taskCount} tasks (${summary.totalRuns} runs)`,
      `${summary.totalInputTokens.toLocaleString()} in tok`,
      `p50 ${fmtMs(summary.p50LatencyMs)} · ${summary.avgTokensPerSec.toFixed(0)} t/s`,
      `${summary.passRate.toFixed(1)}% · ${summary.cleanRunRate.toFixed(0)}% clean`,
      `${fmtCost(summary.totalCostUsd)} total`,
    ];
  }, [flowRecord, activeStage, summary]);

  const compareSiblings = useMemo(
    () => (selectedRecord ? (taskGroups[selectedRecord.task_id] ?? [selectedRecord]) : []),
    [selectedRecord, taskGroups],
  );

  return (
    <>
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
                void handleFileUpload(e.target.files?.[0]);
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
              onClick={downloadFilteredJsonl}
              className="h-9 cursor-pointer rounded-md bg-card px-3 text-ink shadow-border hover:shadow-border-hover"
            >
              Export .jsonl
            </button>
            {isLocalOverride && (
              <button
                type="button"
                onClick={revertToSample}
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
              {records.length} trace records ({summary.passedRuns} passed, {summary.failedRuns} failed)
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
              onChange={(e) => setWatchUrl(e.target.value)}
              className="h-8 w-44 rounded bg-paper px-2 text-xs tabular-nums shadow-border outline-none"
            />
            {streamState === "live" ? (
              <button
                type="button"
                onClick={disconnectStream}
                className="h-8 cursor-pointer rounded bg-warn px-3 font-medium text-paper"
              >
                Disconnect live
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void connectLiveStream()}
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
                onClick={() => (replaying ? stopReplayTimer() : startReplay(replaySpeed))}
                aria-pressed={replaying}
                className={`h-8 cursor-pointer rounded px-3 font-semibold ${
                  replaying ? "bg-warn text-paper" : "bg-ink text-paper hover:opacity-90"
                }`}
              >
                {replaying ? "Pause replay" : "Replay pipeline"}
              </button>
              <button
                type="button"
                onClick={stepReplay}
                className="h-8 cursor-pointer rounded bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
              >
                Step
              </button>
              <button
                type="button"
                onClick={resetReplay}
                className="h-8 cursor-pointer rounded bg-paper px-2.5 text-muted shadow-border hover:text-ink"
              >
                Reset
              </button>
              <div className="inline-flex rounded bg-paper p-0.5 shadow-border" role="group" aria-label="Replay speed">
                {([1, 2, 4] as const).map((sp) => (
                  <button
                    type="button"
                    key={sp}
                    onClick={() => {
                      setReplaySpeed(sp);
                      if (replaying) startReplay(sp);
                    }}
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
                  Replay {boundedRecordIdx + 1}/{replayPool.length}:{" "}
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
              const strokeColor = isActive
                ? failedNow
                  ? "var(--error)"
                  : "var(--accent)"
                : "var(--line)";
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
                        onClick={() => setModelFilter(activeFilter ? "all" : m.model_id)}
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

      <section id="waterfall" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">3. Trace latency waterfall</h2>
            <p className="text-sm text-muted">
              Filter by model, benchmark, verdict, or text. Click any bar to inspect the exact prompt and output.
            </p>
          </div>
          <span className="text-xs text-quiet">
            Showing {filtered.length} of {records.length} traces
          </span>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search task ID, prompt, output, or grader reason"
            aria-label="Search pipeline traces"
            className={`${control} w-full sm:w-72`}
          />
          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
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
            onChange={(e) => setBenchFilter(e.target.value)}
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
          <div className="inline-flex rounded-md bg-card p-1 text-sm shadow-border" role="group" aria-label="Filter by status">
            {(["all", "passed", "failed", "flagged"] as StatusFilter[]).map((st) => (
              <button
                type="button"
                key={st}
                onClick={() => setStatusFilter(st)}
                aria-pressed={statusFilter === st}
                className={`cursor-pointer rounded px-3 py-1 ${
                  statusFilter === st ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                {st === "all" ? "All" : st === "passed" ? "Passed" : st === "failed" ? "Failed" : "Style hits"}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-[10px] bg-card p-8 text-center text-sm text-quiet shadow-border">
            No trace records match these filters.
          </div>
        ) : (
          <div className="divide-y divide-line rounded-[10px] bg-card shadow-border">
            {filtered.map((rec, idx) => {
              const selected = selectedRecord?.id === rec.id;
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
                  onClick={() => {
                    stopReplayTimer();
                    setSelectedId(rec.id);
                    setReplayCursor(idx * 5 + 4);
                  }}
                  aria-current={selected ? "true" : undefined}
                  className={`grid w-full cursor-pointer grid-cols-1 items-center gap-2 px-3 py-2.5 text-left text-xs transition-colors hover:bg-track sm:grid-cols-[210px_1fr_180px] sm:gap-4 ${
                    selected ? "bg-track/80" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          rec.passed ? "bg-accent text-paper" : "bg-error text-paper"
                        }`}
                      >
                        {rec.passed ? "PASS" : "FAIL"}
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

      {selectedRecord && (
        <section id="inspector" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">4. Input -&gt; Output trace inspector</h2>
              <p className="text-sm text-muted">
                Inspect the exact prompt hash, deterministic grading rule, stage latency split, and raw output for{" "}
                <strong className="text-ink">{selectedRecord.task_id}</strong>.
              </p>
            </div>
            <div className="inline-flex rounded-md bg-card p-1 text-xs shadow-border" role="group" aria-label="Inspector mode">
              <button
                type="button"
                onClick={() => setCompareMode(false)}
                aria-pressed={!compareMode}
                className={`cursor-pointer rounded px-3 py-1 ${!compareMode ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
              >
                Single trace
              </button>
              <button
                type="button"
                onClick={() => setCompareMode(true)}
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
                      onClick={() => void copySha(selectedRecord.prompt_sha256)}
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
                      selectedRecord.passed ? "bg-accent text-paper" : "bg-error text-paper"
                    }`}
                  >
                    {selectedRecord.passed ? "PASS" : "FAIL"}
                  </span>
                </div>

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
                      Penalty {selectedRecord.style_signals.penalty}/100 (
                      {selectedRecord.style_signals.flags.join(", ")})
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
                    <dd className="text-[11px] tabular-nums text-muted">
                      {selectedRecord.tokens_per_sec.toFixed(1)} tok/s
                    </dd>
                  </div>
                  <div className="rounded bg-paper p-2.5 shadow-border">
                    <dt className="text-[11px] text-quiet">Run cost</dt>
                    <dd className="mt-1 font-semibold tabular-nums">{fmtCost(selectedRecord.cost_usd)}</dd>
                    <dd className="text-[11px] text-muted">{selectedRecord.provider}</dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <div className="text-xs font-semibold text-quiet">Raw model output</div>
                  <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-ink shadow-border">
                    {selectedRecord.output}
                  </pre>
                </div>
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
                {compareSiblings.map((item) => (
                  <article key={item.id} className="flex min-w-0 flex-col rounded-[10px] bg-card p-4 shadow-border">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">{item.model_name}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          item.passed ? "bg-accent text-paper" : "bg-error text-paper"
                        }`}
                      >
                        {item.passed ? "PASS" : "FAIL"}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] tabular-nums text-quiet">
                      {fmtMs(item.latency_ms)} · {item.tokens_per_sec.toFixed(0)} t/s · {fmtCost(item.cost_usd)} ·{" "}
                      {item.style_signals.penalty} style pts · {item.reason}
                    </div>
                    <pre className="mt-3 max-h-48 flex-1 overflow-auto whitespace-pre-wrap break-words rounded bg-paper p-3 text-xs text-ink shadow-border">
                      {item.output}
                    </pre>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
