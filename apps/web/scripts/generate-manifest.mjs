#!/usr/bin/env node
/**
 * Generates deterministic cryptographic dataset manifest for /status and
 * Cloudflare Cron benchmark monitoring (apps/web/public/monitor-manifest.json).
 *
 * Intentionally omits volatile timestamps so repeated builds against identical
 * data/*.json files produce byte-for-byte identical output.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(webDir, "../..");
const outPath = path.join(webDir, "public", "monitor-manifest.json");

const TRACKED_FILES = [
  "data/benchmarks.json",
  "data/occupations.json",
  "data/leaderboard.json",
  "data/pipeline_sample.json",
];

const GRADERS = ["exact", "contains", "regex", "number", "json_keys", "deslop"];

function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

const files = {};
const parsed = {};
const digestParts = [];

for (const rel of TRACKED_FILES) {
  const fullPath = path.join(repoRoot, rel);
  const raw = readFileSync(fullPath);
  const sha256 = sha256Hex(raw);
  files[rel] = { sha256, bytes: raw.byteLength };
  parsed[rel] = JSON.parse(raw.toString("utf-8"));
  digestParts.push(`${rel}:${sha256}`);
}

const datasetSha256 = sha256Hex(Buffer.from(digestParts.join("\n"), "utf-8"));
const benchmarksDoc = parsed["data/benchmarks.json"];
const occupationsDoc = parsed["data/occupations.json"];
const leaderboardDoc = parsed["data/leaderboard.json"];
const pipelineDoc = parsed["data/pipeline_sample.json"];

const manifest = {
  schemaVersion: 1,
  updated: String(leaderboardDoc.updated ?? ""),
  sample: Boolean(leaderboardDoc.sample),
  counts: {
    benchmarks: Array.isArray(benchmarksDoc.benchmarks) ? benchmarksDoc.benchmarks.length : 0,
    occupations: Array.isArray(occupationsDoc.occupations) ? occupationsDoc.occupations.length : 0,
    models: Array.isArray(leaderboardDoc.models) ? leaderboardDoc.models.length : 0,
    leaderboardBenchmarks: Array.isArray(leaderboardDoc.benchmarks) ? leaderboardDoc.benchmarks.length : 0,
    samplePipelineRuns: Array.isArray(pipelineDoc.records) ? pipelineDoc.records.length : 0,
    graders: GRADERS.length,
  },
  graders: GRADERS,
  datasetSha256,
  files,
};

mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
console.log(`Wrote ${path.relative(repoRoot, outPath)} (datasetSha256=${datasetSha256.slice(0, 12)}...)`);
