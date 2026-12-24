/**
 * Cloudflare-native benchmark monitor for NaCHO3.org.
 *
 * Runs on a 6-hour Cloudflare Cron trigger (0 *\/6 * * *) and via staff-only
 * POST /__gate/monitor/run. Stores aggregate, non-PII results in D1 (`monitor_runs`)
 * and serves public status JSON on GET /api/health and GET /api/monitor.
 */
import { FLAG_SAMPLE_BANNER, FLAG_SITE_ACCESS, safeEqual, type Tag } from "../gate";

export interface MonitorEnv {
  DB: Pick<D1Database, "prepare" | "batch">;
  FLAGS: Pick<Flagship, "getStringDetails" | "getBooleanValue">;
  ASSETS: Pick<Fetcher, "fetch">;
  SITE_ORIGIN?: string;
  STAFF_KEY: string;
  ALERT_WEBHOOK_URL?: string;
}

export type MonitorTrigger = "cron" | "manual";
export type MonitorStatus = "ok" | "warn" | "fail";

export interface ManifestSummary {
  schemaVersion: number;
  updated: string;
  sample: boolean;
  datasetSha256: string;
  counts: {
    benchmarks: number;
    occupations: number;
    models: number;
    leaderboardBenchmarks: number;
    samplePipelineRuns: number;
    graders: number;
  };
  graders: string[];
  files: Record<string, { sha256: string; bytes: number }>;
}

export interface MonitorRunRecord {
  id: string;
  checked_at: number;
  trigger: MonitorTrigger;
  status: MonitorStatus;
  dataset_sha256: string;
  dataset_updated: string;
  is_sample: number;
  benchmarks_count: number;
  occupations_count: number;
  d1_ok: number;
  flags_ok: number;
  assets_ok: number;
  scoring_ok: number;
  latency_ms: number;
  details_json: string;
}

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const PUBLIC_ASSET_PATHS = ["/occupations", "/benchmarks", "/pipeline", "/status", "/privacy"] as const;

export const WAITLIST_CRON = "0 15 * * *";
export const MONITOR_CRON = "0 */6 * * *";

function jsonResponse(payload: unknown, status: number, cacheControl: string): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
    },
  });
}

function originOf(env: MonitorEnv): string {
  return (env.SITE_ORIGIN || "https://nacho3.org").replace(/\/+$/, "");
}

function weightedMean(scores: Record<string, number | undefined>, weights: Record<string, number>): number {
  let num = 0;
  let den = 0;
  for (const [id, w] of Object.entries(weights)) {
    const val = scores[id];
    if (w > 0 && typeof val === "number" && Number.isFinite(val)) {
      num += val * w;
      den += w;
    }
  }
  return den > 0 ? num / den : 0;
}

/** Deterministic edge parity canary: verifies weighted mean + missing-score renormalization. */
export function runEdgeScoringCanary(): { ok: boolean; detail: string } {
  const weights = { a: 0.5, b: 0.3, c: 0.2 };
  const full = weightedMean({ a: 80, b: 90, c: 70 }, weights);
  const partial = weightedMean({ a: 80, b: 60 }, weights);
  const zero = weightedMean({ a: 80 }, { a: 0, b: 0 });
  const expectedFull = 81.0;
  const expectedPartial = (80 * 0.5 + 60 * 0.3) / 0.8;

  const ok =
    Math.abs(full - expectedFull) < 1e-6 &&
    Math.abs(partial - expectedPartial) < 1e-6 &&
    zero === 0 &&
    full > partial;

  return {
    ok,
    detail: ok
      ? "weighted mean, renormalization, and zero-weight checks passed"
      : `canary mismatch: full=${full} partial=${partial} zero=${zero}`,
  };
}

function isValidManifest(raw: unknown): raw is ManifestSummary {
  if (!raw || typeof raw !== "object") return false;
  const m = raw as Record<string, unknown>;
  return (
    typeof m.datasetSha256 === "string" &&
    m.datasetSha256.length === 64 &&
    typeof m.updated === "string" &&
    typeof m.sample === "boolean" &&
    typeof m.counts === "object" &&
    m.counts !== null
  );
}

async function fetchManifest(env: MonitorEnv): Promise<ManifestSummary | null> {
  try {
    const res = await env.ASSETS.fetch(new Request(`${originOf(env)}/monitor-manifest.json`));
    if (!res.ok) return null;
    const parsed: unknown = await res.json();
    return isValidManifest(parsed) ? parsed : null;
  } catch (err) {
    console.error(JSON.stringify({ monitor: "manifest_fetch_error", error: err instanceof Error ? err.message : String(err) }));
    return null;
  }
}

async function checkD1(env: MonitorEnv): Promise<{ ok: boolean; error?: string }> {
  try {
    const row = await env.DB.prepare("SELECT 1 AS ok FROM sqlite_master LIMIT 1").first<{ ok: number }>();
    return { ok: row !== null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function checkFlags(env: MonitorEnv): Promise<{ ok: boolean; siteAccess: string; showSampleBanner: boolean; error?: string }> {
  const ctx: FlagshipEvaluationContext = { targetingKey: "monitor" };
  try {
    const access = await env.FLAGS.getStringDetails(FLAG_SITE_ACCESS, "coming-soon", ctx);
    const banner = await env.FLAGS.getBooleanValue(FLAG_SAMPLE_BANNER, true, ctx);
    return {
      ok: !access.errorCode,
      siteAccess: access.value,
      showSampleBanner: banner,
      ...(access.errorCode ? { error: String(access.errorCode) } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      siteAccess: "unknown",
      showSampleBanner: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkAssets(env: MonitorEnv): Promise<{ ok: boolean; manifest: ManifestSummary | null; statuses: Record<string, number> }> {
  const origin = originOf(env);
  const statuses: Record<string, number> = {};
  let allOk = true;
  for (const path of PUBLIC_ASSET_PATHS) {
    try {
      const res = await env.ASSETS.fetch(new Request(`${origin}${path}`, { method: "GET" }));
      statuses[path] = res.status;
      if (res.status !== 200) allOk = false;
    } catch (err) {
      console.error(JSON.stringify({ monitor: "asset_probe_error", path, error: err instanceof Error ? err.message : String(err) }));
      statuses[path] = 0;
      allOk = false;
    }
  }
  const manifest = await fetchManifest(env);
  return { ok: allOk && manifest !== null, manifest, statuses };
}

async function notifyWebhook(env: MonitorEnv, record: MonitorRunRecord, details: Record<string, unknown>): Promise<void> {
  if (!env.ALERT_WEBHOOK_URL) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(env.ALERT_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        service: "nacho3-web",
        event: "benchmark_monitor_alert",
        status: record.status,
        checkedAt: new Date(record.checked_at).toISOString(),
        datasetSha256: record.dataset_sha256,
        latencyMs: record.latency_ms,
        details,
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch (err) {
    console.error(JSON.stringify({ monitor: "webhook_error", error: err instanceof Error ? err.message : String(err) }));
  }
}

export async function runMonitorCheck(env: MonitorEnv, trigger: MonitorTrigger): Promise<MonitorRunRecord> {
  const started = Date.now();
  const [d1, flags, assets] = await Promise.all([checkD1(env), checkFlags(env), checkAssets(env)]);
  const scoring = runEdgeScoringCanary();
  const latencyMs = Math.max(0, Date.now() - started);

  let status: MonitorStatus = "ok";
  if (!d1.ok || !assets.ok || !scoring.ok) {
    status = "fail";
  } else if (!flags.ok) {
    status = "warn";
  }

  const manifest = assets.manifest;
  const details = {
    d1Error: d1.error ?? null,
    flagError: flags.error ?? null,
    siteAccess: flags.siteAccess,
    showSampleBanner: flags.showSampleBanner,
    assetStatuses: assets.statuses,
    manifestLoaded: manifest !== null,
    scoringDetail: scoring.detail,
  };

  const record: MonitorRunRecord = {
    id: crypto.randomUUID(),
    checked_at: Date.now(),
    trigger,
    status,
    dataset_sha256: manifest?.datasetSha256 ?? "missing",
    dataset_updated: manifest?.updated ?? "unknown",
    is_sample: manifest ? (manifest.sample ? 1 : 0) : 1,
    benchmarks_count: manifest?.counts.benchmarks ?? 0,
    occupations_count: manifest?.counts.occupations ?? 0,
    d1_ok: d1.ok ? 1 : 0,
    flags_ok: flags.ok ? 1 : 0,
    assets_ok: assets.ok ? 1 : 0,
    scoring_ok: scoring.ok ? 1 : 0,
    latency_ms: latencyMs,
    details_json: JSON.stringify(details),
  };

  if (d1.ok) {
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO monitor_runs (
            id, checked_at, trigger, status, dataset_sha256, dataset_updated,
            is_sample, benchmarks_count, occupations_count,
            d1_ok, flags_ok, assets_ok, scoring_ok, latency_ms, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          record.id,
          record.checked_at,
          record.trigger,
          record.status,
          record.dataset_sha256,
          record.dataset_updated,
          record.is_sample,
          record.benchmarks_count,
          record.occupations_count,
          record.d1_ok,
          record.flags_ok,
          record.assets_ok,
          record.scoring_ok,
          record.latency_ms,
          record.details_json,
        ),
        env.DB.prepare("DELETE FROM monitor_runs WHERE checked_at < ?").bind(record.checked_at - RETENTION_MS),
      ]);
    } catch (err) {
      console.error(JSON.stringify({ monitor: "d1_insert_error", error: err instanceof Error ? err.message : String(err) }));
    }
  }

  const logPayload = {
    monitor: "benchmark_check",
    trigger,
    status: record.status,
    latencyMs: record.latency_ms,
    d1Ok: d1.ok,
    flagsOk: flags.ok,
    assetsOk: assets.ok,
    scoringOk: scoring.ok,
    datasetSha256: record.dataset_sha256.slice(0, 12),
  };
  if (status === "ok") {
    console.log(JSON.stringify(logPayload));
  } else {
    console.error(JSON.stringify(logPayload));
    await notifyWebhook(env, record, details);
  }

  return record;
}

async function readRecentRuns(env: MonitorEnv, limit: number): Promise<MonitorRunRecord[]> {
  try {
    const res = await env.DB.prepare(
      `SELECT id, checked_at, trigger, status, dataset_sha256, dataset_updated,
              is_sample, benchmarks_count, occupations_count,
              d1_ok, flags_ok, assets_ok, scoring_ok, latency_ms, details_json
       FROM monitor_runs
       ORDER BY checked_at DESC
       LIMIT ?`,
    )
      .bind(limit)
      .all<MonitorRunRecord>();
    return res.results;
  } catch (err) {
    console.error(JSON.stringify({ monitor: "d1_read_error", error: err instanceof Error ? err.message : String(err) }));
    return [];
  }
}

function summarizeRunRow(row: MonitorRunRecord) {
  return {
    id: row.id,
    checkedAt: new Date(row.checked_at).toISOString(),
    trigger: row.trigger,
    status: row.status,
    datasetSha256: row.dataset_sha256,
    datasetUpdated: row.dataset_updated,
    sample: row.is_sample === 1,
    benchmarksCount: row.benchmarks_count,
    occupationsCount: row.occupations_count,
    checks: {
      d1: row.d1_ok === 1,
      flags: row.flags_ok === 1,
      assets: row.assets_ok === 1,
      scoring: row.scoring_ok === 1,
    },
    latencyMs: row.latency_ms,
  };
}

export async function handleMonitorRoutes(
  request: Request,
  env: MonitorEnv,
  url: URL,
  tags: Tag[],
): Promise<Response | null> {
  if (url.pathname === "/api/health" && request.method === "GET") {
    const [d1, flags, manifest] = await Promise.all([checkD1(env), checkFlags(env), fetchManifest(env)]);
    const scoring = runEdgeScoringCanary();
    const recent = d1.ok ? await readRecentRuns(env, 1) : [];
    const status: MonitorStatus = !d1.ok || !scoring.ok ? "fail" : !flags.ok ? "warn" : "ok";

    return jsonResponse(
      {
        status,
        service: "nacho3-web",
        timestamp: new Date().toISOString(),
        dataset: manifest
          ? {
              sample: manifest.sample,
              updated: manifest.updated,
              datasetSha256: manifest.datasetSha256,
              benchmarks: manifest.counts.benchmarks,
              occupations: manifest.counts.occupations,
            }
          : null,
        checks: {
          d1: d1.ok,
          flags: flags.ok,
          scoring: scoring.ok,
        },
        lastMonitorRun: recent[0] ? summarizeRunRow(recent[0]) : null,
      },
      d1.ok ? 200 : 503,
      "no-store",
    );
  }

  if (url.pathname === "/api/monitor" && request.method === "GET") {
    const [d1, flags, manifest] = await Promise.all([checkD1(env), checkFlags(env), fetchManifest(env)]);
    const scoring = runEdgeScoringCanary();
    const runs = d1.ok ? await readRecentRuns(env, 48) : [];
    const okRuns = runs.filter((r) => r.status === "ok").length;
    const passRatePct = runs.length > 0 ? Math.round((okRuns / runs.length) * 1000) / 10 : null;
    const currentStatus: MonitorStatus = !d1.ok || !scoring.ok ? "fail" : !flags.ok ? "warn" : "ok";

    return jsonResponse(
      {
        status: currentStatus,
        service: "nacho3-web",
        schedule: MONITOR_CRON,
        timestamp: new Date().toISOString(),
        currentChecks: {
          d1: d1.ok,
          flags: flags.ok,
          scoring: scoring.ok,
          assets: manifest !== null,
        },
        passRatePct,
        totalRuns: runs.length,
        manifest,
        runs: runs.map(summarizeRunRow),
      },
      200,
      "public, max-age=60",
    );
  }

  if (url.pathname === "/__gate/monitor/run") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405, "no-store");
    }
    const headerKey = request.headers.get("x-staff-key") ?? "";
    const authorized = tags.includes("internal") || (Boolean(env.STAFF_KEY) && safeEqual(headerKey, env.STAFF_KEY));
    if (!authorized) {
      return jsonResponse({ error: "Forbidden" }, 403, "no-store");
    }
    const saved = await runMonitorCheck(env, "manual");
    return jsonResponse(summarizeRunRow(saved), saved.status === "fail" ? 500 : 200, "no-store");
  }

  return null;
}
