import type { PipelineRecord } from "@/lib/pipeline";
import type { LocalResultsOverlay, ScoreBenchmark, ScoreModel } from "@/lib/scoring";

export function downloadTextFile(filename: string, content: string, mimeType = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type CustomTasksSpec = {
  roleId: string;
  roleTitle: string;
  topBenchmarkId?: string;
  failureHint?: string;
  includeDeslop?: boolean;
};

/** Generate starter JSONL tasks tailored to the user profile (including a deslop style-signal task). */
export function buildCustomTasksJsonl(spec: CustomTasksSpec): string {
  const cleanRoleId = (spec.roleId || "custom").trim().toLowerCase() || "custom";
  const roleTitle = (spec.roleTitle || "Custom profile").trim() || "Custom profile";
  const topBench = (spec.topBenchmarkId || "custom_eval").trim() || "custom_eval";
  const cleanFailure = (spec.failureHint || "").replace(/\s+/g, " ").trim().slice(0, 140);

  const verifyPrompt = cleanFailure
    ? `Context risk from your Q&A: "${cleanFailure}". If a required source record is missing, what exact word should you output first: VERIFY or GUESS?`
    : "If a required source record is missing, what exact word should you output first: VERIFY or GUESS?";

  const tasks: Array<Record<string, unknown>> = [
    {
      id: `${cleanRoleId}-json`,
      benchmark_id: topBench,
      system: `You assist a ${roleTitle}. Return strict JSON only.`,
      prompt: `Return a JSON object with keys 'summary', 'risks', and 'next_action' for a routine ${roleTitle} review.`,
      grader: "json_keys",
      expected_keys: ["summary", "risks", "next_action"],
    },
    {
      id: `${cleanRoleId}-check`,
      benchmark_id: topBench,
      system: `Be concise and factual for a ${roleTitle}.`,
      prompt: verifyPrompt,
      grader: "exact",
      expected: "VERIFY",
    },
    {
      id: `${cleanRoleId}-ratio`,
      benchmark_id: "custom_eval",
      system: "Answer with the final numeric calculation included clearly.",
      prompt: "A team processes 240 items per day and automates 25% of them. How many items stay manual?",
      grader: "number",
      expected: 180,
      tolerance: 0.01,
    },
  ];

  if (spec.includeDeslop !== false) {
    tasks.push({
      id: `${cleanRoleId}-deslop`,
      benchmark_id: "ifeval",
      system: `Write plain factual prose for a ${roleTitle}. Avoid filler openers, stock slogans, and em-dashes.`,
      prompt: `Write a crisp two-sentence status note for a ${roleTitle} stating two completed checks and one open blocker. Include the exact phrase "${roleTitle}".`,
      grader: "deslop",
      max_penalty: 0,
      required_terms: [roleTitle],
    });
  }

  return tasks.map((t) => JSON.stringify(t)).join("\n") + "\n";
}

/** Convert run_records.jsonl traces into a /occupations-compatible LocalResultsOverlay and results.json string. */
export function pipelineRecordsToResultsOverlay(
  records: PipelineRecord[],
  baseBenchmarks: ScoreBenchmark[],
  suiteName = "pipeline-trace-export",
): { overlay: LocalResultsOverlay; rawJson: string } {
  const byModel = new Map<string, PipelineRecord[]>();
  for (const r of records) {
    const list = byModel.get(r.model_id);
    if (list) list.push(r);
    else byModel.set(r.model_id, [r]);
  }

  const baseById = new Map(baseBenchmarks.map((b) => [b.id, b]));
  const benchSet = new Set<string>();
  const models: ScoreModel[] = [];

  for (const [modelId, list] of byModel) {
    const byBench = new Map<string, PipelineRecord[]>();
    for (const r of list) {
      benchSet.add(r.benchmark_id);
      const bList = byBench.get(r.benchmark_id);
      if (bList) bList.push(r);
      else byBench.set(r.benchmark_id, [r]);
    }

    const scores: Record<string, number> = {};
    for (const [bid, items] of byBench) {
      const passed = items.filter((i) => i.passed).length;
      scores[bid] = Math.round((passed / items.length) * 1000) / 10;
    }

    const first = list[0];
    const providerLower = (first?.provider ?? "local").toLowerCase();
    const totalTok = list.reduce((acc, i) => acc + i.input_tokens + i.output_tokens, 0);
    const totalCost = list.reduce((acc, i) => acc + i.cost_usd, 0);
    const blendedEstimate = totalTok > 0 ? Number(((totalCost / totalTok) * 1_000_000).toFixed(2)) : 0;

    models.push({
      id: modelId,
      name: first?.model_name ?? modelId,
      provider: first?.provider ?? "Local",
      open: ["ollama", "vllm", "local", "deepseek"].includes(providerLower),
      released: (first?.timestamp ?? "").slice(0, 7) || "local",
      context: 200000,
      price_in: blendedEstimate,
      price_out: blendedEstimate,
      scores,
    });
  }

  const benchIds = Array.from(benchSet);
  const weightEach = benchIds.length > 0 ? Number((1 / benchIds.length).toFixed(4)) : 1;
  const benchmarks: ScoreBenchmark[] = benchIds.map((id) => {
    const known = baseById.get(id);
    if (known) return { ...known };
    return {
      id,
      name: id,
      short: id.slice(0, 14),
      category: "Custom",
      weight: weightEach,
    };
  });

  const updated = new Date().toISOString().slice(0, 10);
  const meta = {
    updated,
    suiteName,
    recordCount: records.length,
  };

  const payload = {
    sample: false,
    updated,
    benchmarks,
    models,
    meta,
  };

  return {
    overlay: { models, benchmarks, meta },
    rawJson: JSON.stringify(payload, null, 2) + "\n",
  };
}
