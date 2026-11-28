"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import PipelineFlowSection from "@/components/pipeline/PipelineFlowSection";
import PipelineModelsSection from "@/components/pipeline/PipelineModelsSection";
import PipelineTraceInspector from "@/components/pipeline/PipelineTraceInspector";
import PipelineWaterfallSection from "@/components/pipeline/PipelineWaterfallSection";
import { fmtCost, fmtMs, type StatusFilter, type StreamState } from "@/components/pipeline/formatters";
import { data as leaderboardData } from "@/lib/data";
import {
  exportRecordsJsonl,
  groupRecordsByTask,
  parseRunRecordsJsonl,
  summarizePipeline,
  type PipelineRecord,
} from "@/lib/pipeline";
import { downloadTextFile, pipelineRecordsToResultsOverlay } from "@/lib/suiteTasks";
import {
  getActivePriorityServerSnapshot,
  getActivePrioritySnapshot,
  parseStoredPriority,
  subscribeActivePriority,
} from "@/lib/priorityStore";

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
    for (const item of activePriority.priorities) map.set(item.benchmarkId, item.tier);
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
  const [replayCursor, setReplayCursor] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 4>(2);

  useEffect(() => {
    return () => {
      if (replayTimerRef.current !== null) window.clearInterval(replayTimerRef.current);
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, []);

  const summary = useMemo(() => summarizePipeline(records), [records]);
  const taskGroups = useMemo(() => groupRecordsByTask(records), [records]);
  const modelOptions = useMemo(() => summary.byModel.map((m) => ({ id: m.model_id, name: m.model_name })), [summary]);
  const benchmarkOptions = useMemo(() => Array.from(new Set(records.map((r) => r.benchmark_id))).sort(), [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records
      .filter((r) => modelFilter === "all" || r.model_id === modelFilter)
      .filter((r) => benchFilter === "all" || r.benchmark_id === benchFilter)
      .filter((r) => {
        if (statusFilter === "all") return true;
        if (statusFilter === "passed") return r.passed;
        if (statusFilter === "failed") return r.status === "failed";
        if (statusFilter === "error") return r.status === "error";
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

  const maxFilteredLatency = useMemo(() => Math.max(...filtered.map((r) => r.latency_ms), 1), [filtered]);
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
      const res = parseRunRecordsJsonl(await file.text());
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
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json: unknown = await resp.json();
      const rawList =
        json && typeof json === "object" && !Array.isArray(json) && "records" in json
          ? (json as { records?: unknown[] }).records
          : [];
      const initialParsed = parseRunRecordsJsonl(JSON.stringify({ records: rawList ?? [] }));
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
          setRecords((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [...prev, incoming]));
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
    downloadTextFile("filtered_run_records.jsonl", content + "\n", "application/x-ndjson");
  }

  function downloadResultsJson() {
    const pool = filtered.length > 0 ? filtered : records;
    const { rawJson } = pipelineRecordsToResultsOverlay(pool, leaderboardData.benchmarks, initialSuiteName);
    downloadTextFile("results.json", rawJson, "application/json");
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
        `${flowRecord.status === "error" ? "ERR" : flowRecord.passed ? "PASS" : "FAIL"} · ${flowRecord.style_signals.total_hits} style`,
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
      <PipelineFlowSection
        fileInputRef={fileInputRef}
        recordsCount={records.length}
        summary={summary}
        sourceLabel={sourceLabel}
        isLocalOverride={isLocalOverride}
        watchUrl={watchUrl}
        onWatchUrlChange={setWatchUrl}
        streamState={streamState}
        loadError={loadError}
        streamError={streamError}
        replaying={replaying}
        replaySpeed={replaySpeed}
        activeStage={activeStage}
        boundedRecordIdx={boundedRecordIdx}
        replayPoolLength={replayPool.length}
        flowRecord={flowRecord}
        stageValues={stageValues}
        onFileUpload={(f) => void handleFileUpload(f)}
        onDownloadJsonl={downloadFilteredJsonl}
        onDownloadResultsJson={downloadResultsJson}
        onRevertToSample={revertToSample}
        onConnectLive={() => void connectLiveStream()}
        onDisconnectLive={disconnectStream}
        onToggleReplay={() => (replaying ? stopReplayTimer() : startReplay(replaySpeed))}
        onStepReplay={stepReplay}
        onResetReplay={resetReplay}
        onChangeSpeed={(sp) => {
          setReplaySpeed(sp);
          if (replaying) startReplay(sp);
        }}
      />

      <PipelineModelsSection
        summary={summary}
        modelFilter={modelFilter}
        onToggleModelFilter={setModelFilter}
      />

      <PipelineWaterfallSection
        totalRecordsCount={records.length}
        errorRunsCount={summary.errorRuns}
        filtered={filtered}
        maxFilteredLatency={maxFilteredLatency}
        selectedId={selectedRecord?.id ?? null}
        priorityTierByBench={priorityTierByBench}
        query={query}
        onQueryChange={setQuery}
        modelFilter={modelFilter}
        onModelFilterChange={setModelFilter}
        modelOptions={modelOptions}
        benchFilter={benchFilter}
        onBenchFilterChange={setBenchFilter}
        benchmarkOptions={benchmarkOptions}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        onSelectRecord={(id, idx) => {
          stopReplayTimer();
          setSelectedId(id);
          setReplayCursor(idx * 5 + 4);
        }}
      />

      {selectedRecord && (
        <PipelineTraceInspector
          selectedRecord={selectedRecord}
          compareMode={compareMode}
          compareSiblings={compareSiblings}
          copiedSha={copiedSha}
          onSetCompareMode={setCompareMode}
          onCopySha={(sha) => void copySha(sha)}
        />
      )}
    </>
  );
}
