import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeStyleSignals,
  exportRecordsJsonl,
  groupRecordsByTask,
  inspectExpectedMatch,
  parseRunRecordsJsonl,
  percentile,
  summarizePipeline,
  type PipelineRecord,
} from "../src/lib/pipeline.ts";
import type { ScoreBenchmark } from "../src/lib/scoring.ts";
import { buildCustomTasksJsonl, pipelineRecordsToResultsOverlay } from "../src/lib/suiteTasks.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../..");

const sampleRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/pipeline_sample.json"), "utf8")) as {
  sample: boolean;
  records: PipelineRecord[];
};

describe("pipeline parsing and stats", () => {
  it("computes nearest-rank percentiles accurately", () => {
    assert.equal(percentile([], 50), 0);
    assert.equal(percentile([120], 95), 120);
    assert.equal(percentile([100, 200, 300, 400], 50), 200);
    assert.equal(percentile([100, 200, 300, 400], 95), 400);
  });

  it("parses legacy JSONL lines without stages and enriched JSON payloads", () => {
    const legacyJsonl = [
      JSON.stringify({
        model_id: "mock-strong",
        benchmark_id: "custom_eval",
        task_id: "t1",
        passed: true,
        reason: "exact match",
        input_tokens: 40,
        output_tokens: 12,
        latency_ms: 250,
        cost_usd: 0.0002,
        output: "VERIFY",
      }),
      JSON.stringify({
        model_id: "mock-fast",
        benchmark_id: "custom_eval",
        task_id: "t1",
        passed: false,
        reason: "mismatch",
        input_tokens: 40,
        output_tokens: 15,
        latency_ms: 120,
        cost_usd: 0.0001,
        output: "GUESS",
      }),
    ].join("\n");

    const parsed = parseRunRecordsJsonl(legacyJsonl);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.records.length, 2);
      assert.equal(parsed.records[0].status, "passed");
      assert.equal(parsed.records[1].status, "failed");
      assert.equal(parsed.records[0].stages.inference_ms, 250);
    }

    assert.equal(parseRunRecordsJsonl("").ok, false);
    assert.equal(parseRunRecordsJsonl("{not-json}").ok, false);
    assert.equal(parseRunRecordsJsonl('{"foo": 1}').ok, false);
  });

  it("summarizes pipeline metrics, groups tasks, and round-trips JSONL", () => {
    const summary = summarizePipeline(sampleRaw.records);
    assert.equal(summary.totalRuns, 24);
    assert.equal(summary.modelCount, 4);
    assert.equal(summary.taskCount, 6);
    assert.equal(summary.passedRuns, 19);
    assert.equal(summary.failedRuns, 5);
    assert.ok(summary.p50LatencyMs > 0);
    assert.ok(summary.p95LatencyMs >= summary.p50LatencyMs);
    assert.ok(summary.costPerPassUsd !== null && summary.costPerPassUsd > 0);

    const grouped = groupRecordsByTask(sampleRaw.records);
    assert.equal(Object.keys(grouped).length, 6);
    assert.equal(grouped["dev-patch-1"].length, 4);

    const exported = exportRecordsJsonl(sampleRaw.records);
    const reParsed = parseRunRecordsJsonl(exported);
    assert.equal(reParsed.ok, true);
    if (reParsed.ok) {
      assert.equal(reParsed.records.length, 24);
    }
  });

  it("validates integrity of bundled data/pipeline_sample.json and computes style signals", () => {
    assert.equal(sampleRaw.sample, true);
    assert.equal(sampleRaw.records.length, 24);
    const flaggedCount = sampleRaw.records.filter((r) => r.style_signals.total_hits > 0).length;
    assert.ok(flaggedCount >= 2);
    for (const r of sampleRaw.records) {
      assert.match(r.prompt_sha256, /^[0-9a-f]{64}$/);
      assert.ok(r.prompt.length > 0);
      assert.ok(r.output.length > 0);
      assert.ok(r.style_signals.penalty >= 0 && r.style_signals.penalty <= 100);
      const stageSum = r.stages.preprocess_ms + r.stages.inference_ms + r.stages.grade_ms;
      assert.ok(Math.abs(stageSum - r.latency_ms) <= 1.5, `stage sum ${stageSum} vs latency ${r.latency_ms}`);
    }

    const detected = analyzeStyleSignals("Certainly! It's not just a patch\u2014it's clearer. In conclusion, ship it.");
    assert.equal(detected.em_dashes, 1);
    assert.equal(detected.binary_contrasts, 1);
    assert.equal(detected.rlhf_openers, 2);
    assert.ok(detected.penalty >= 60);
  });

  it("inspects Expected vs Actual criteria and highlights matched segments", () => {
    const schemaFail = sampleRaw.records.find((r) => r.id === "deepseek-v3-1:schema-json-1");
    assert.ok(schemaFail);
    const schemaDiff = inspectExpectedMatch(schemaFail);
    assert.deepEqual(
      schemaDiff.checks.map((c) => [c.label, c.matched]),
      [
        ["status", true],
        ["risk_level", true],
        ["owner", false],
      ],
    );
    assert.ok(schemaDiff.segments.some((s) => s.matched && s.text.includes("status")));

    const toolPass = sampleRaw.records.find((r) => r.id === "gpt-5:tool-call-1");
    assert.ok(toolPass);
    const toolDiff = inspectExpectedMatch(toolPass);
    assert.equal(toolDiff.checks[0]?.matched, true);
    assert.ok(toolDiff.segments.some((s) => s.matched));
  });

  it("generates custom_tasks.jsonl with deslop task and converts run_records to results overlay", () => {
    const jsonl = buildCustomTasksJsonl({
      roleId: "lawyer",
      roleTitle: "Lawyer",
      topBenchmarkId: "ruler",
      failureHint: "Missed carve-out on page 80",
      includeDeslop: true,
    });
    const parsedTasks = jsonl
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { id: string; grader: string; max_penalty?: number });
    assert.equal(parsedTasks.length, 4);
    const deslopTask = parsedTasks.find((t) => t.grader === "deslop");
    assert.ok(deslopTask);
    assert.equal(deslopTask.max_penalty, 0);

    const baseCatalog: ScoreBenchmark[] = [
      { id: "ruler", name: "RULER", short: "RULER", category: "Long Context", weight: 0.25 },
      { id: "ifeval", name: "IFEval", short: "IFEval", category: "Formatting", weight: 0.25 },
    ];
    const { overlay, rawJson } = pipelineRecordsToResultsOverlay(sampleRaw.records, baseCatalog, "sample-loop");
    assert.equal(overlay.models.length, 4);
    assert.equal(overlay.meta.recordCount, 24);
    const gpt5 = overlay.models.find((m) => m.id === "gpt-5");
    assert.ok(gpt5);
    assert.equal(gpt5.scores.ruler, 100);
    assert.ok(rawJson.includes('"sample-loop"'));
  });

  it("summarizes provider error records cleanly alongside passed and failed traces", () => {
    const withError = parseRunRecordsJsonl(
      JSON.stringify({
        model_id: "mock-error",
        benchmark_id: "custom_eval",
        task_id: "t-err",
        passed: false,
        status: "error",
        reason: "provider error: HTTP 503",
        input_tokens: 0,
        output_tokens: 0,
        latency_ms: 410,
        cost_usd: 0,
        output: "",
      }),
    );
    assert.equal(withError.ok, true);
    if (withError.ok) {
      const sum = summarizePipeline(withError.records);
      assert.equal(sum.errorRuns, 1);
      assert.equal(sum.failedRuns, 0);
      assert.equal(sum.byModel[0]?.errors, 1);
      const diff = inspectExpectedMatch(withError.records[0]);
      assert.equal(diff.segments.length, 1);
    }
  });
});
