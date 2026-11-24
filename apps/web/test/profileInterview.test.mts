import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeProfileTranscript,
  formatTranscriptMarkdown,
  rankDirectoryByPriority,
  stripTranscriptTimestamps,
  type DirectoryBenchmarkLite,
} from "../src/lib/profileInterview.ts";
import type { OccupationProfile, ScoreBenchmark } from "../src/lib/scoring.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../..");

const leaderboardRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/leaderboard.json"), "utf8")) as {
  benchmarks: ScoreBenchmark[];
};
const occupationsRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/occupations.json"), "utf8")) as {
  occupations: OccupationProfile[];
};
const directoryRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/benchmarks.json"), "utf8")) as {
  benchmarks: DirectoryBenchmarkLite[];
};

describe("transcript cleaning", () => {
  it("strips WebVTT and SRT counters and timestamps cleanly", () => {
    const vtt = `WEBVTT

1
00:00:01.000 --> 00:00:04.200
I am a lawyer reviewing long contracts.

2
00:00:04.500 --> 00:00:08.100
Hallucinated case citations hurt most.`;
    const cleaned = stripTranscriptTimestamps(vtt);
    assert.equal(cleaned, "I am a lawyer reviewing long contracts. Hallucinated case citations hurt most.");
  });
});

describe("profile priority derivation", () => {
  it("handles empty inputs without false signals", () => {
    const empty = analyzeProfileTranscript({ answers: {} }, occupationsRaw.occupations, leaderboardRaw.benchmarks);
    assert.equal(empty.hasSignals, false);
    assert.equal(empty.priorities.length, 0);
  });

  it("extracts lawyer role, P1 RULER priority, 200K context, and quotes", () => {
    const res = analyzeProfileTranscript(
      {
        answers: {
          role: "I am a corporate lawyer reviewing M&A contracts and drafting legal memos.",
          failure: "Hallucinating a fake case citation or missing a carve-out buried on page 80.",
          inputs: "Long contracts and discovery packets around 200K tokens.",
          privacy: "Hosted enterprise cloud APIs are fine.",
          budget: "Accuracy comes first; balanced cost around 15M tokens.",
        },
      },
      occupationsRaw.occupations,
      leaderboardRaw.benchmarks,
    );

    assert.equal(res.hasSignals, true);
    assert.equal(res.primaryRoleId, "lawyer");
    assert.equal(res.priorities[0].benchmarkId, "ruler");
    assert.equal(res.priorities[0].tier, "P1");
    assert.equal(res.constraints.minContext, 200000);
    assert.ok(res.priorities.some((p) => p.benchmarkId === "simpleqa" && (p.tier === "P1" || p.tier === "P2")));
    assert.ok(res.matchedQuotes.length > 0);
  });

  it("detects dual physician + medical-scientist blend and HIPAA open-weights preference", () => {
    const res = analyzeProfileTranscript(
      {
        answers: {
          role: "I am an internal medicine physician and clinical researcher reading medical trials.",
          failure: "Unsafe clinical triage advice or wrong drug dosing facts.",
          inputs: "Patient charts and research manuscripts up to 200K tokens.",
          privacy: "HIPAA means open-weights models self-hosted on our private cluster.",
          budget: "Patient safety and diagnostic accuracy come first before token price.",
        },
      },
      occupationsRaw.occupations,
      leaderboardRaw.benchmarks,
    );

    assert.equal(res.primaryRoleId, "physician");
    assert.equal(res.blendRoleId, "medical-scientist");
    assert.equal(res.priorities[0].benchmarkId, "healthbench");
    assert.equal(res.constraints.access, "open");
    assert.equal(res.constraints.costPriority, "accuracy-first");
  });

  it("detects software developer tight-budget constraint <= $1/1M and heavy volume", () => {
    const res = analyzeProfileTranscript(
      {
        answers: {
          role: "I am a software developer building backend APIs and debugging repos.",
          failure: "Broken multi-file patches and wrong function calls.",
          inputs: "GitHub repositories around 200K tokens plus Linux shell tools.",
          privacy: "Open weights preferred.",
          budget: "Tight budget under $1 per million tokens for heavy agent runs around 80M tokens.",
        },
      },
      occupationsRaw.occupations,
      leaderboardRaw.benchmarks,
    );

    assert.equal(res.primaryRoleId, "software-developer");
    assert.equal(res.priorities[0].benchmarkId, "swe_bench_verified");
    assert.equal(res.constraints.costPriority, "budget-first");
    assert.equal(res.constraints.maxPrice, 1);
    assert.equal(res.constraints.monthlyMillionsHint, 80);
  });
});

describe("directory prioritization and transcript markdown export", () => {
  it("ranks role-matched benchmarks above historical benchmarks in the directory", () => {
    const lawyerPriority = analyzeProfileTranscript(
      {
        answers: {
          role: "Corporate lawyer reviewing long contracts.",
          failure: "Fake case citations.",
          inputs: "Discovery binders 200K tokens.",
        },
      },
      occupationsRaw.occupations,
      leaderboardRaw.benchmarks,
    );

    const rankedMap = rankDirectoryByPriority(directoryRaw.benchmarks, lawyerPriority, occupationsRaw.occupations);
    assert.equal(rankedMap.ruler.tier, "P1");
    assert.ok(rankedMap.nolima.tier === "P1");
    assert.ok(rankedMap.ruler.score > rankedMap.mnist.score);
    assert.equal(rankedMap.whetstone.tier, null);

    const md = formatTranscriptMarkdown({ role: "Corporate lawyer" }, "", lawyerPriority);
    assert.ok(md.includes("Corporate lawyer"));
    assert.ok(md.includes("[P1]"));
    assert.equal(md.includes("\u2014"), false);
  });
});
