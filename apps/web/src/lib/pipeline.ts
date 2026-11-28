export type PipelineStages = {
  preprocess_ms: number;
  inference_ms: number;
  grade_ms: number;
};

export type PipelineStyleSignals = {
  penalty: number;
  total_hits: number;
  em_dashes: number;
  buzzwords: number;
  binary_contrasts: number;
  rlhf_openers: number;
  flags: string[];
};

export type PipelineStatus = "passed" | "failed" | "error";

export type PipelineRecord = {
  id: string;
  model_id: string;
  model_name: string;
  provider: string;
  model_version: string;
  benchmark_id: string;
  task_id: string;
  system: string;
  prompt: string;
  grader: string;
  expected: string;
  prompt_sha256: string;
  temperature: number;
  seed: number;
  passed: boolean;
  status: PipelineStatus;
  reason: string;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  tokens_per_sec: number;
  cost_usd: number;
  output: string;
  style_signals: PipelineStyleSignals;
  stages: PipelineStages;
  timestamp: string;
};

export type ModelPipelineStats = {
  model_id: string;
  model_name: string;
  provider: string;
  runs: number;
  passed: number;
  failed: number;
  errors: number;
  passRate: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgTokensPerSec: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  avgPreprocessMs: number;
  avgInferenceMs: number;
  avgGradeMs: number;
  avgStylePenalty: number;
  cleanRunRate: number;
  totalStyleHits: number;
  totalCostUsd: number;
  costPerPassUsd: number | null;
};

export type BucketSummary = {
  key: string;
  runs: number;
  passed: number;
  passRate: number;
  p50LatencyMs: number;
};

export type PipelineSummary = {
  totalRuns: number;
  modelCount: number;
  taskCount: number;
  passedRuns: number;
  failedRuns: number;
  errorRuns: number;
  passRate: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgTokensPerSec: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  avgStylePenalty: number;
  cleanRunRate: number;
  totalStyleHits: number;
  signalCounts: {
    em_dashes: number;
    buzzwords: number;
    binary_contrasts: number;
    rlhf_openers: number;
  };
  totalCostUsd: number;
  costPerPassUsd: number | null;
  byModel: ModelPipelineStats[];
  byBenchmark: BucketSummary[];
  byGrader: BucketSummary[];
};

export type PipelineParseResult =
  | { ok: true; records: PipelineRecord[] }
  | { ok: false; error: string };

const CODE_FENCE_RE = /```[\s\S]*?```/g;
const BINARY_CONTRAST_RE =
  /(?:\bit['’]?s not\b[^.!?\n]{1,60}(?:[,;\u2014]|--)\s*\bit['’]?s\b|\bnot just\b[^.!?\n]{1,60}\bbut\b|\bisn['’]?t\b[^.!?\n]{1,60}(?:[,;\u2014]|--)\s*\bit['’]?s\b|\bdoes not simply\b[^.!?\n]{1,60}\bit\b)/gi;
const RLHF_OPENER_RE =
  /(?:^\s*(?:certainly|absolutely)\s*[!.,:]|\b(?:in conclusion|to summarize|to sum up)\b[,!.:]?)/gim;

/** Compute deterministic phrasing signals without making AI authorship claims. */
export function analyzeStyleSignals(text: string): PipelineStyleSignals {
  const prose = (text || "").replace(CODE_FENCE_RE, " ");
  const emDashes = (prose.match(/\u2014/g) ?? []).length;
  const binaryContrasts = (prose.match(BINARY_CONTRAST_RE) ?? []).length;
  const rlhfOpeners = (prose.match(RLHF_OPENER_RE) ?? []).length;

  const flags: string[] = [];
  if (emDashes > 0) flags.push(`em_dash x${emDashes}`);
  if (binaryContrasts > 0) flags.push(`binary_contrast x${binaryContrasts}`);
  if (rlhfOpeners > 0) flags.push(`rlhf_opener x${rlhfOpeners}`);

  const totalHits = emDashes + binaryContrasts + rlhfOpeners;
  const penalty = Math.min(100, emDashes * 12 + binaryContrasts * 18 + rlhfOpeners * 18);

  return {
    penalty,
    total_hits: totalHits,
    em_dashes: emDashes,
    buzzwords: 0,
    binary_contrasts: binaryContrasts,
    rlhf_openers: rlhfOpeners,
    flags,
  };
}

/** Nearest-rank percentile over positive numeric samples (0 on empty). */
export function percentile(values: number[], p: number): number {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (clean.length === 0) return 0;
  const clamped = Math.max(0, Math.min(100, p));
  if (clamped === 0) return clean[0];
  const idx = Math.ceil((clamped / 100) * clean.length) - 1;
  return clean[Math.max(0, Math.min(clean.length - 1, idx))];
}

function asNumber(val: unknown, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function asString(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function normalizeStyleSignals(raw: unknown, outputText: string): PipelineStyleSignals {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return analyzeStyleSignals(outputText);
  }
  const s = raw as Record<string, unknown>;
  const emDashes = Math.max(0, Math.round(asNumber(s.em_dashes, 0)));
  const buzzwords = Math.max(0, Math.round(asNumber(s.buzzwords, 0)));
  const binaryContrasts = Math.max(0, Math.round(asNumber(s.binary_contrasts, 0)));
  const rlhfOpeners = Math.max(0, Math.round(asNumber(s.rlhf_openers, 0)));
  const totalHits = Math.max(
    emDashes + buzzwords + binaryContrasts + rlhfOpeners,
    Math.round(asNumber(s.total_hits, 0)),
  );
  const computedPenalty = Math.min(100, emDashes * 12 + buzzwords * 15 + binaryContrasts * 18 + rlhfOpeners * 18);
  const penalty = Math.max(0, Math.min(100, Math.round(asNumber(s.penalty, computedPenalty))));
  const flags = Array.isArray(s.flags)
    ? s.flags.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
    : [];
  return {
    penalty,
    total_hits: totalHits,
    em_dashes: emDashes,
    buzzwords,
    binary_contrasts: binaryContrasts,
    rlhf_openers: rlhfOpeners,
    flags,
  };
}

/** Normalize a raw run record into the typed pipeline trace shape. */
export function normalizePipelineRecord(raw: unknown, index = 0): PipelineRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const modelId = asString(r.model_id).trim();
  const taskId = asString(r.task_id).trim();
  if (!modelId || !taskId) return null;

  const passed = Boolean(r.passed);
  const rawStatus = asString(r.status).trim().toLowerCase();
  const status: PipelineStatus =
    rawStatus === "passed" || rawStatus === "failed" || rawStatus === "error"
      ? rawStatus
      : passed
        ? "passed"
        : "failed";

  const latencyMs = Math.max(0, asNumber(r.latency_ms, 0));
  const inputTokens = Math.max(0, asNumber(r.input_tokens, 0));
  const outputTokens = Math.max(0, asNumber(r.output_tokens, 0));

  const rawStages =
    r.stages && typeof r.stages === "object" && !Array.isArray(r.stages)
      ? (r.stages as Record<string, unknown>)
      : null;
  const preprocessMs = rawStages ? Math.max(0, asNumber(rawStages.preprocess_ms, 0)) : 0;
  const gradeMs = rawStages ? Math.max(0, asNumber(rawStages.grade_ms, 0)) : 0;
  const inferenceMs = rawStages
    ? Math.max(0, asNumber(rawStages.inference_ms, latencyMs))
    : Math.max(0, latencyMs - preprocessMs - gradeMs);

  const computedTps = latencyMs > 0 && outputTokens > 0 ? Number((outputTokens / (latencyMs / 1000)).toFixed(1)) : 0;
  const tokensPerSec = Math.max(0, asNumber(r.tokens_per_sec, computedTps));

  const benchmarkId = asString(r.benchmark_id, "custom_eval").trim() || "custom_eval";
  const expectedVal =
    typeof r.expected === "string"
      ? r.expected
      : r.expected !== undefined && r.expected !== null
        ? JSON.stringify(r.expected)
        : "";
  const outputText = asString(r.output);

  return {
    id: asString(r.id).trim() || `${modelId}:${taskId}:${index}`,
    model_id: modelId,
    model_name: asString(r.model_name).trim() || asString(r.model_version).trim() || modelId,
    provider: asString(r.provider).trim() || "local",
    model_version: asString(r.model_version).trim() || modelId,
    benchmark_id: benchmarkId,
    task_id: taskId,
    system: asString(r.system),
    prompt: asString(r.prompt, "(prompt omitted in legacy run record)"),
    grader: asString(r.grader, "deterministic").trim() || "deterministic",
    expected: expectedVal,
    prompt_sha256: asString(r.prompt_sha256),
    temperature: asNumber(r.temperature, 0),
    seed: asNumber(r.seed, 42),
    passed,
    status,
    reason: asString(r.reason),
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    latency_ms: latencyMs > 0 ? latencyMs : Number((preprocessMs + inferenceMs + gradeMs).toFixed(2)),
    tokens_per_sec: tokensPerSec,
    cost_usd: Math.max(0, asNumber(r.cost_usd, 0)),
    output: outputText,
    style_signals: normalizeStyleSignals(r.style_signals, outputText),
    stages: {
      preprocess_ms: preprocessMs,
      inference_ms: inferenceMs,
      grade_ms: gradeMs,
    },
    timestamp: asString(r.timestamp),
  };
}

/** Parse newline-delimited run_records.jsonl OR JSON ({ records: [...] } / [...]). */
export function parseRunRecordsJsonl(rawText: string): PipelineParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: "File is empty." };
  }

  const rawItems: unknown[] = [];
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (Array.isArray(obj.records)) {
        rawItems.push(...obj.records);
      } else {
        rawItems.push(obj);
      }
    } catch {
      // Fall through to JSONL parsing (multi-line JSON objects starting with { and ending with }).
    }
  } else if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      if (!Array.isArray(arr)) return { ok: false, error: "Expected an array or records list." };
      rawItems.push(...arr);
    } catch {
      return { ok: false, error: "Invalid JSON array in trace file." };
    }
  }

  if (rawItems.length === 0) {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (let i = 0; i < lines.length; i++) {
      try {
        rawItems.push(JSON.parse(lines[i]));
      } catch {
        return { ok: false, error: `Invalid JSON on line ${i + 1}.` };
      }
    }
  }

  const records: PipelineRecord[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const rec = normalizePipelineRecord(rawItems[i], i);
    if (!rec) {
      return { ok: false, error: `Record #${i + 1} is missing model_id or task_id.` };
    }
    records.push(rec);
  }

  if (records.length === 0) {
    return { ok: false, error: "No pipeline run records found." };
  }
  return { ok: true, records };
}

function summarizeBuckets(records: PipelineRecord[], keyFn: (r: PipelineRecord) => string): BucketSummary[] {
  const groups = new Map<string, PipelineRecord[]>();
  for (const r of records) {
    const k = keyFn(r);
    const list = groups.get(k);
    if (list) list.push(r);
    else groups.set(k, [r]);
  }
  return Array.from(groups, ([key, list]) => {
    const passed = list.filter((r) => r.passed).length;
    return {
      key,
      runs: list.length,
      passed,
      passRate: list.length > 0 ? (passed / list.length) * 100 : 0,
      p50LatencyMs: percentile(
        list.map((r) => r.latency_ms),
        50,
      ),
    };
  }).sort((a, b) => b.runs - a.runs || a.key.localeCompare(b.key));
}

export function summarizePipeline(records: PipelineRecord[]): PipelineSummary {
  const modelMap = new Map<string, PipelineRecord[]>();
  const taskSet = new Set<string>();

  for (const r of records) {
    taskSet.add(r.task_id);
    const list = modelMap.get(r.model_id);
    if (list) list.push(r);
    else modelMap.set(r.model_id, [r]);
  }

  const byModel: ModelPipelineStats[] = Array.from(modelMap, ([modelId, list]) => {
    const runs = list.length;
    const passed = list.filter((r) => r.passed).length;
    const errors = list.filter((r) => r.status === "error").length;
    const failed = runs - passed - errors;
    const latencies = list.map((r) => r.latency_ms);
    const tpsVals = list.map((r) => r.tokens_per_sec).filter((v) => v > 0);
    const totalInputTokens = list.reduce((acc, r) => acc + r.input_tokens, 0);
    const totalOutputTokens = list.reduce((acc, r) => acc + r.output_tokens, 0);
    const totalCostUsd = list.reduce((acc, r) => acc + r.cost_usd, 0);
    const avgPre = list.reduce((acc, r) => acc + r.stages.preprocess_ms, 0) / runs;
    const avgInf = list.reduce((acc, r) => acc + r.stages.inference_ms, 0) / runs;
    const avgGrade = list.reduce((acc, r) => acc + r.stages.grade_ms, 0) / runs;
    const avgStylePenalty = list.reduce((acc, r) => acc + r.style_signals.penalty, 0) / runs;
    const cleanRuns = list.filter((r) => r.style_signals.total_hits === 0).length;
    const totalStyleHits = list.reduce((acc, r) => acc + r.style_signals.total_hits, 0);

    return {
      model_id: modelId,
      model_name: list[0]?.model_name ?? modelId,
      provider: list[0]?.provider ?? "local",
      runs,
      passed,
      failed,
      errors,
      passRate: runs > 0 ? (passed / runs) * 100 : 0,
      p50LatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      avgTokensPerSec: tpsVals.length > 0 ? tpsVals.reduce((a, b) => a + b, 0) / tpsVals.length : 0,
      totalInputTokens,
      totalOutputTokens,
      avgPreprocessMs: avgPre,
      avgInferenceMs: avgInf,
      avgGradeMs: avgGrade,
      avgStylePenalty,
      cleanRunRate: runs > 0 ? (cleanRuns / runs) * 100 : 100,
      totalStyleHits,
      totalCostUsd,
      costPerPassUsd: passed > 0 ? totalCostUsd / passed : null,
    };
  }).sort((a, b) => {
    if (Math.abs(b.passRate - a.passRate) > 1e-6) return b.passRate - a.passRate;
    if (Math.abs(a.p50LatencyMs - b.p50LatencyMs) > 1e-6) return a.p50LatencyMs - b.p50LatencyMs;
    return a.model_name.localeCompare(b.model_name);
  });

  const totalRuns = records.length;
  const passedRuns = records.filter((r) => r.passed).length;
  const errorRuns = records.filter((r) => r.status === "error").length;
  const failedRuns = totalRuns - passedRuns - errorRuns;
  const allLatencies = records.map((r) => r.latency_ms);
  const allTps = records.map((r) => r.tokens_per_sec).filter((v) => v > 0);
  const totalInputTokens = records.reduce((acc, r) => acc + r.input_tokens, 0);
  const totalOutputTokens = records.reduce((acc, r) => acc + r.output_tokens, 0);
  const avgStylePenalty = totalRuns > 0 ? records.reduce((acc, r) => acc + r.style_signals.penalty, 0) / totalRuns : 0;
  const cleanRuns = records.filter((r) => r.style_signals.total_hits === 0).length;
  const cleanRunRate = totalRuns > 0 ? (cleanRuns / totalRuns) * 100 : 100;
  const totalStyleHits = records.reduce((acc, r) => acc + r.style_signals.total_hits, 0);
  const signalCounts = {
    em_dashes: records.reduce((acc, r) => acc + r.style_signals.em_dashes, 0),
    buzzwords: records.reduce((acc, r) => acc + r.style_signals.buzzwords, 0),
    binary_contrasts: records.reduce((acc, r) => acc + r.style_signals.binary_contrasts, 0),
    rlhf_openers: records.reduce((acc, r) => acc + r.style_signals.rlhf_openers, 0),
  };
  const totalCostUsd = records.reduce((acc, r) => acc + r.cost_usd, 0);

  return {
    totalRuns,
    modelCount: byModel.length,
    taskCount: taskSet.size,
    passedRuns,
    failedRuns,
    errorRuns,
    passRate: totalRuns > 0 ? (passedRuns / totalRuns) * 100 : 0,
    p50LatencyMs: percentile(allLatencies, 50),
    p95LatencyMs: percentile(allLatencies, 95),
    avgTokensPerSec: allTps.length > 0 ? allTps.reduce((a, b) => a + b, 0) / allTps.length : 0,
    totalInputTokens,
    totalOutputTokens,
    avgStylePenalty,
    cleanRunRate,
    totalStyleHits,
    signalCounts,
    totalCostUsd,
    costPerPassUsd: passedRuns > 0 ? totalCostUsd / passedRuns : null,
    byModel,
    byBenchmark: summarizeBuckets(records, (r) => r.benchmark_id),
    byGrader: summarizeBuckets(records, (r) => r.grader),
  };
}

export function groupRecordsByTask(records: PipelineRecord[]): Record<string, PipelineRecord[]> {
  const out: Record<string, PipelineRecord[]> = {};
  for (const r of records) {
    if (!out[r.task_id]) out[r.task_id] = [];
    out[r.task_id].push(r);
  }
  return out;
}

export function exportRecordsJsonl(records: PipelineRecord[]): string {
  return records.map((r) => JSON.stringify(r)).join("\n");
}

export type ExpectedCriterionCheck = {
  label: string;
  matched: boolean;
};

export type HighlightedSegment = {
  text: string;
  matched: boolean;
};

export type ExpectedDiffInspection = {
  checks: ExpectedCriterionCheck[];
  segments: HighlightedSegment[];
};

function parseExpectedList(expected: string): string[] {
  const trimmed = expected.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v).trim()).filter(Boolean);
      }
    } catch {
      return [trimmed];
    }
  }
  return [trimmed];
}

function buildLiteralHighlights(output: string, needles: string[]): HighlightedSegment[] {
  if (!output || needles.length === 0) return [{ text: output, matched: false }];
  const ranges: Array<[number, number]> = [];
  const lowerOut = output.toLowerCase();
  for (const rawNeedle of needles) {
    const needle = rawNeedle.toLowerCase();
    if (!needle) continue;
    let idx = lowerOut.indexOf(needle);
    while (idx >= 0) {
      ranges.push([idx, idx + rawNeedle.length]);
      idx = lowerOut.indexOf(needle, idx + Math.max(1, rawNeedle.length));
    }
  }
  if (ranges.length === 0) return [{ text: output, matched: false }];
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);

  const merged: Array<[number, number]> = [];
  for (const [s, e] of ranges) {
    const prev = merged[merged.length - 1];
    if (!prev || s > prev[1]) merged.push([s, e]);
    else if (e > prev[1]) prev[1] = e;
  }

  const out: HighlightedSegment[] = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) out.push({ text: output.slice(cursor, s), matched: false });
    out.push({ text: output.slice(s, e), matched: true });
    cursor = e;
  }
  if (cursor < output.length) out.push({ text: output.slice(cursor), matched: false });
  return out;
}

/** Compare a record's expected criteria against raw output for diff inspection. */
export function inspectExpectedMatch(record: PipelineRecord): ExpectedDiffInspection {
  const output = record.output || "";
  const grader = record.grader.trim().toLowerCase();
  const expected = record.expected.trim();

  if (!expected) {
    return { checks: [], segments: [{ text: output, matched: false }] };
  }

  if (grader === "json_keys") {
    const required = parseExpectedList(expected);
    let parsedKeys: Set<string> | null = null;
    try {
      const start = output.indexOf("{");
      const end = output.lastIndexOf("}");
      const candidate = start >= 0 && end > start ? output.slice(start, end + 1) : output;
      const obj: unknown = JSON.parse(candidate);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        parsedKeys = new Set(Object.keys(obj));
      }
    } catch {
      parsedKeys = null;
    }

    const checks = required.map((key) => ({
      label: key,
      matched: parsedKeys ? parsedKeys.has(key) : output.toLowerCase().includes(`"${key.toLowerCase()}"`),
    }));
    const presentPatterns = checks.filter((c) => c.matched).map((c) => `"${c.label}"`);
    return {
      checks,
      segments: buildLiteralHighlights(output, presentPatterns),
    };
  }

  if (grader === "regex") {
    try {
      const re = new RegExp(expected, "gi");
      const matches = Array.from(output.matchAll(re)).filter((m) => m[0].length > 0);
      if (matches.length === 0) {
        return {
          checks: [{ label: `/${expected}/`, matched: false }],
          segments: [{ text: output, matched: false }],
        };
      }
      const segments: HighlightedSegment[] = [];
      let cursor = 0;
      for (const m of matches) {
        const start = m.index ?? 0;
        const end = start + m[0].length;
        if (start > cursor) segments.push({ text: output.slice(cursor, start), matched: false });
        segments.push({ text: output.slice(start, end), matched: true });
        cursor = end;
      }
      if (cursor < output.length) segments.push({ text: output.slice(cursor), matched: false });
      return {
        checks: [{ label: `/${expected}/`, matched: true }],
        segments,
      };
    } catch {
      return {
        checks: [{ label: expected, matched: record.passed }],
        segments: [{ text: output, matched: false }],
      };
    }
  }

  const targets = parseExpectedList(expected);
  const lowerOut = output.toLowerCase();
  const checks = targets.map((t) => ({
    label: t,
    matched: grader === "exact" ? output.trim().toLowerCase() === t.toLowerCase() : lowerOut.includes(t.toLowerCase()),
  }));
  const matchedNeedles = checks.filter((c) => c.matched).map((c) => c.label);
  return {
    checks,
    segments: buildLiteralHighlights(output, matchedNeedles),
  };
}
