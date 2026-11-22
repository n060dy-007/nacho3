import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  blendOccupationWeights,
  buildOccupationMatrix,
  buildOccupationSuiteJson,
  compareModelsForWeights,
  computeBlendedPrice,
  decodeProfileParams,
  encodeProfileParams,
  estimateMonthlyCost,
  filterPersonalModels,
  normalizeWeights,
  parseLocalResultsJson,
  roleWeightsMap,
  scoreModelsForWeights,
  type OccupationProfile,
  type ScoreBenchmark,
  type ScoreModel,
} from "../src/lib/scoring.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../..");

const leaderboardRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/leaderboard.json"), "utf8")) as {
  sample: boolean;
  benchmarks: ScoreBenchmark[];
  models: ScoreModel[];
};
const occupationsRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/occupations.json"), "utf8")) as {
  occupations: OccupationProfile[];
};
const benchmarksRaw = JSON.parse(fs.readFileSync(path.join(rootDir, "data/benchmarks.json"), "utf8")) as {
  benchmarks: Array<{ id: string; name: string; metric: string; harness?: string; url: string }>;
};

describe("scoring math", () => {
  const toyBenchmarks: ScoreBenchmark[] = [
    { id: "a", name: "A", short: "A", category: "Cat", weight: 0.6 },
    { id: "b", name: "B", short: "B", category: "Cat", weight: 0.4 },
  ];

  const toyModels: ScoreModel[] = [
    {
      id: "m1",
      name: "Alpha",
      provider: "P1",
      open: false,
      released: "2026-01",
      context: 200000,
      price_in: 4,
      price_out: 16,
      scores: { a: 90, b: 50 },
    },
    {
      id: "m2",
      name: "Beta",
      provider: "P2",
      open: true,
      released: "2026-01",
      context: 128000,
      price_in: 1,
      price_out: 5,
      scores: { a: 60, b: 95 },
    },
    {
      id: "m3",
      name: "Gamma",
      provider: "P3",
      open: true,
      released: "2026-01",
      context: 128000,
      price_in: 2,
      price_out: 10,
      scores: { a: 80 },
    },
  ];

  it("computes normalized weighted mean and missing-score renormalization", () => {
    const norm = normalizeWeights({ a: 3, b: -5 }, toyBenchmarks);
    assert.equal(norm.a, 1);
    assert.equal(norm.b, 0);

    const ranked = scoreModelsForWeights(toyModels, toyBenchmarks, { a: 10, b: 90 });
    assert.equal(ranked[0].id, "m2");
    assert.ok(Math.abs(ranked[0].personalScore - 91.5) < 1e-9);
    const gamma = ranked.find((m) => m.id === "m3");
    assert.ok(gamma);
    assert.equal(gamma.coverage.scored, 1);
    assert.equal(gamma.coverage.active, 2);
    assert.ok(Math.abs(gamma.personalScore - 80) < 1e-9);
  });

  it("returns zero personalScore when all weights are zero and calculates rankDelta", () => {
    const zeroRanked = scoreModelsForWeights(toyModels, toyBenchmarks, { a: 0, b: 0 });
    for (const m of zeroRanked) {
      assert.equal(m.personalScore, 0);
    }

    const mA: ScoreModel = { ...toyModels[0], scores: { a: 80, b: 60 } };
    const mB: ScoreModel = { ...toyModels[1], scores: { a: 60, b: 95 } };
    const shifted = scoreModelsForWeights([mA, mB], toyBenchmarks, { a: 90, b: 10 });
    assert.equal(shifted[0].id, "m1");
    assert.equal(shifted[0].generalRank, 2);
    assert.equal(shifted[0].personalRank, 1);
    assert.equal(shifted[0].rankDelta, 1);
    assert.equal(shifted[1].rankDelta, -1);
  });

  it("filters models cleanly by access, price, and context", () => {
    const ranked = scoreModelsForWeights(toyModels, toyBenchmarks, { a: 50, b: 50 });
    assert.equal(computeBlendedPrice(toyModels[0]), 7);
    const openCheap = filterPersonalModels(ranked, { access: "open", maxPrice: 3, minContext: null });
    assert.deepEqual(
      openCheap.map((m) => m.id),
      ["m2"],
    );
    const highCtx = filterPersonalModels(ranked, { access: "all", maxPrice: null, minContext: 200000 });
    assert.deepEqual(
      highCtx.map((m) => m.id),
      ["m1"],
    );
  });
});

describe("hybrid role blending, head-to-head comparison, matrix, and monthly cost", () => {
  it("blends primary and secondary occupation weights and clamps percentages", () => {
    const dev = occupationsRaw.occupations.find((o) => o.id === "software-developer")!;
    const pm = occupationsRaw.occupations.find((o) => o.id === "product-manager")!;

    const zeroBlend = blendOccupationWeights(dev, pm, 0, leaderboardRaw.benchmarks);
    assert.deepEqual(zeroBlend, roleWeightsMap(dev, leaderboardRaw.benchmarks));

    const thirtyBlend = blendOccupationWeights(dev, pm, 30, leaderboardRaw.benchmarks);
    assert.equal(thirtyBlend.swe_bench_verified, Math.round(0.7 * 35 + 0.3 * 10));
    assert.equal(thirtyBlend.ruler, Math.round(0.7 * 10 + 0.3 * 25));

    const clampedHigh = blendOccupationWeights(dev, pm, 80, leaderboardRaw.benchmarks);
    assert.deepEqual(clampedHigh, blendOccupationWeights(dev, pm, 50, leaderboardRaw.benchmarks));
  });

  it("computes head-to-head benchmark swings summing identically to scoreDiff and monthly cost", () => {
    const dev = occupationsRaw.occupations.find((o) => o.id === "software-developer")!;
    const weights = roleWeightsMap(dev, leaderboardRaw.benchmarks);
    const ranked = scoreModelsForWeights(leaderboardRaw.models, leaderboardRaw.benchmarks, weights);
    const sonnet = ranked[0];
    const deepseek = ranked.find((m) => m.id === "deepseek-v3-1")!;

    const cmp = compareModelsForWeights(sonnet, deepseek, leaderboardRaw.benchmarks, weights);
    const swingSum = cmp.swings.reduce((acc, s) => acc + s.weightedSwing, 0);
    assert.ok(Math.abs(swingSum - cmp.scoreDiff) < 1e-6);
    assert.ok(Math.abs(cmp.swings[0].weightedSwing) >= Math.abs(cmp.swings[1].weightedSwing));
    assert.equal(estimateMonthlyCost(6, 15), 90);
  });

  it("builds a complete 21-occupation matrix with valid winners and margins", () => {
    const matrix = buildOccupationMatrix(leaderboardRaw.models, leaderboardRaw.benchmarks, occupationsRaw.occupations);
    assert.equal(matrix.length, 21);
    for (const row of matrix) {
      assert.ok(row.leader);
      assert.ok(row.bestOpen);
      assert.ok(row.bestValue);
      assert.ok(row.margin >= 0);
      assert.equal(row.topWeights.length, 3);
    }
  });
});

describe("URL profile serialization, local results import, and suite export", () => {
  it("round-trips preset role, hybrid blend, custom weights, and filters", () => {
    const dev = occupationsRaw.occupations.find((o) => o.id === "software-developer")!;
    const pm = occupationsRaw.occupations.find((o) => o.id === "product-manager")!;

    const qsBlended = encodeProfileParams(
      {
        roleId: "software-developer",
        weights: blendOccupationWeights(dev, pm, 30, leaderboardRaw.benchmarks),
        blendRoleId: "product-manager",
        blendPct: 30,
        access: "open",
        maxPrice: 3,
        minContext: 200000,
      },
      occupationsRaw.occupations,
      leaderboardRaw.benchmarks,
    );
    assert.ok(qsBlended.includes("role=software-developer"));
    assert.ok(qsBlended.includes("blend=product-manager%3A30"));
    assert.ok(!qsBlended.includes("&w="));

    const decodedBlend = decodeProfileParams(qsBlended, occupationsRaw.occupations, leaderboardRaw.benchmarks);
    assert.equal(decodedBlend.roleId, "software-developer");
    assert.equal(decodedBlend.blendRoleId, "product-manager");
    assert.equal(decodedBlend.blendPct, 30);
    assert.equal(decodedBlend.access, "open");
    assert.equal(decodedBlend.maxPrice, 3);
    assert.equal(decodedBlend.minContext, 200000);

    const custom = decodeProfileParams(
      "?role=custom&w=bsr:80,ifeval:20,bogus:50&open=0",
      occupationsRaw.occupations,
      leaderboardRaw.benchmarks,
    );
    assert.equal(custom.roleId, "custom");
    assert.equal(custom.access, "closed");
    assert.equal(custom.weights.bsr, 80);
    assert.equal(custom.weights.ifeval, 20);
    assert.equal("bogus" in custom.weights, false);
  });

  it("parses valid runner results.json with extra custom benchmarks and rejects malformed files", () => {
    const validPayload = JSON.stringify({
      updated: "2026-11-22",
      meta: { suiteName: "private-legal", runnerVersion: "0.1.0", recordCount: 4 },
      benchmarks: [{ id: "private_eval", name: "Private Legal", short: "PrivLegal", category: "Custom", weight: 0.25 }],
      models: [
        {
          id: "mock-strong",
          name: "Mock Strong",
          provider: "Mock",
          open: true,
          released: "2026-11",
          context: 200000,
          price_in: 0.5,
          price_out: 1.5,
          scores: { bsr: 82.0, private_eval: 100.0, unlisted_metric: 75.0 },
        },
      ],
    });
    const ok = parseLocalResultsJson(validPayload, leaderboardRaw.benchmarks);
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.data.models.length, 1);
      assert.equal(ok.data.meta.suiteName, "private-legal");
      assert.ok(ok.data.benchmarks.some((b) => b.id === "private_eval" && b.weight === 0.25));
      assert.ok(ok.data.benchmarks.some((b) => b.id === "unlisted_metric" && b.category === "Custom"));
    }

    assert.equal(parseLocalResultsJson("{bad", leaderboardRaw.benchmarks).ok, false);
    assert.equal(parseLocalResultsJson("{}", leaderboardRaw.benchmarks).ok, false);
    assert.equal(
      parseLocalResultsJson(JSON.stringify({ models: [{ id: "x", scores: { bsr: "bad" } }] }), leaderboardRaw.benchmarks)
        .ok,
      false,
    );
  });

  it("exports normalized suite.json with directory metadata", () => {
    const dirMap = new Map(benchmarksRaw.benchmarks.map((b) => [b.id, b]));
    const lawyer = occupationsRaw.occupations.find((o) => o.id === "lawyer");
    assert.ok(lawyer);
    const json = buildOccupationSuiteJson(
      lawyer.title,
      lawyer.soc,
      roleWeightsMap(lawyer, leaderboardRaw.benchmarks),
      leaderboardRaw.benchmarks,
      dirMap,
    );
    const parsed = JSON.parse(json) as {
      occupation: string;
      soc: string;
      benchmarks: Array<{ id: string; scoreKey: string; weight: number }>;
    };
    assert.equal(parsed.occupation, "Lawyer");
    assert.equal(parsed.soc, "23-1011.00");
    assert.ok(parsed.benchmarks[0].scoreKey);
    const total = parsed.benchmarks.reduce((acc, b) => acc + b.weight, 0);
    assert.ok(Math.abs(total - 1) < 0.002);
  });
});

describe("data integrity across leaderboard, occupations, and directory", () => {
  it("validates leaderboard default weights sum to 1 and link to directory", () => {
    const dirIds = new Set(benchmarksRaw.benchmarks.map((b) => b.id));
    const weightSum = leaderboardRaw.benchmarks.reduce((acc, b) => acc + b.weight, 0);
    assert.ok(Math.abs(weightSum - 1) < 1e-9, `expected default weights sum 1.0, got ${weightSum}`);

    for (const b of leaderboardRaw.benchmarks) {
      assert.ok(b.directoryId && dirIds.has(b.directoryId), `missing directoryId ${b.directoryId} for ${b.id}`);
      for (const m of leaderboardRaw.models) {
        assert.equal(typeof m.scores[b.id], "number", `model ${m.id} missing score for ${b.id}`);
      }
    }
  });

  it("validates all 21 occupations and verifies distinct leaders across roles", () => {
    const benchIds = new Set(leaderboardRaw.benchmarks.map((b) => b.id));
    const dirIds = new Set(benchmarksRaw.benchmarks.map((b) => b.id));
    const seenIds = new Set<string>();
    const topOverall = new Set<string>();
    const topOpen = new Set<string>();

    assert.equal(occupationsRaw.occupations.length, 21);

    for (const occ of occupationsRaw.occupations) {
      assert.equal(seenIds.has(occ.id), false, `duplicate occupation id ${occ.id}`);
      seenIds.add(occ.id);
      assert.match(occ.soc, /^\d{2}-\d{4}\.\d{2}$/, `invalid O*NET-SOC code ${occ.soc}`);

      let sum = 0;
      for (const [k, v] of Object.entries(occ.weights)) {
        assert.ok(benchIds.has(k), `occupation ${occ.id} references unknown benchmark ${k}`);
        assert.ok(v > 0, `occupation ${occ.id} has non-positive weight ${k}: ${v}`);
        sum += v;
      }
      assert.equal(sum, 100, `occupation ${occ.id} weights sum to ${sum}, expected 100`);

      for (const rec of occ.recommendedBenchmarks) {
        assert.ok(dirIds.has(rec), `occupation ${occ.id} recommended benchmark ${rec} missing from benchmarks.json`);
      }

      const ranked = scoreModelsForWeights(
        leaderboardRaw.models,
        leaderboardRaw.benchmarks,
        roleWeightsMap(occ, leaderboardRaw.benchmarks),
      );
      topOverall.add(ranked[0].id);
      const bestOpen = ranked.find((m) => m.open);
      assert.ok(bestOpen);
      topOpen.add(bestOpen.id);
    }

    assert.ok(topOverall.size >= 3, `expected >= 3 distinct top overall models, got ${[...topOverall].join(", ")}`);
    assert.ok(topOpen.size >= 3, `expected >= 3 distinct top open-weights models, got ${[...topOpen].join(", ")}`);
  });
});
