import { describe, expect, it, vi } from "vitest";
import { handleMonitorRoutes, runEdgeScoringCanary, runMonitorCheck, type MonitorEnv } from "../src/monitor";

const VALID_MANIFEST = {
  schemaVersion: 1,
  updated: "2026-11-22",
  sample: true,
  datasetSha256: "a".repeat(64),
  counts: {
    benchmarks: 62,
    occupations: 21,
    models: 12,
    leaderboardBenchmarks: 10,
    samplePipelineRuns: 24,
    graders: 6,
  },
  graders: ["exact", "contains", "regex", "number", "json_keys", "deslop"],
  files: {},
};

function makeFakeEnv(options?: { d1Fail?: boolean; assetStatus?: number; flagError?: boolean }) {
  const inserted: unknown[][] = [];
  const deletes: unknown[][] = [];
  const rows: Record<string, unknown>[] = [];

  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async first() {
              if (options?.d1Fail) throw new Error("D1 unavailable");
              return { ok: 1 };
            },
            async all() {
              if (options?.d1Fail) throw new Error("D1 unavailable");
              return { results: rows };
            },
            async run() {
              if (sql.startsWith("INSERT INTO monitor_runs")) {
                inserted.push(args);
                rows.unshift({
                  id: args[0],
                  checked_at: args[1],
                  trigger: args[2],
                  status: args[3],
                  dataset_sha256: args[4],
                  dataset_updated: args[5],
                  is_sample: args[6],
                  benchmarks_count: args[7],
                  occupations_count: args[8],
                  d1_ok: args[9],
                  flags_ok: args[10],
                  assets_ok: args[11],
                  scoring_ok: args[12],
                  latency_ms: args[13],
                  details_json: args[14],
                });
              } else if (sql.startsWith("DELETE FROM monitor_runs")) {
                deletes.push(args);
              }
              return { meta: { changes: 1 } };
            },
          };
        },
        async first() {
          if (options?.d1Fail) throw new Error("D1 unavailable");
          return { ok: 1 };
        },
      };
    },
    async batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const out: D1Result<T>[] = [];
      for (const s of stmts) out.push((await s.run()) as D1Result<T>);
      return out;
    },
  };

  const env: MonitorEnv = {
    DB: {
      prepare: (sql: string) => db.prepare(sql) as D1PreparedStatement,
      batch: db.batch,
    },
    FLAGS: {
      async getStringDetails() {
        return {
          flagKey: "site-access",
          value: "coming-soon",
          reason: "DEFAULT",
          ...(options?.flagError ? { errorCode: "FLAG_NOT_FOUND" } : {}),
        };
      },
      async getBooleanValue() {
        return true;
      },
    },
    ASSETS: {
      async fetch(input: RequestInfo | URL) {
        const rawUrl = input instanceof Request ? input.url : String(input);
        const url = new URL(rawUrl);
        if (url.pathname === "/monitor-manifest.json") {
          return new Response(JSON.stringify(VALID_MANIFEST), {
            status: options?.assetStatus ?? 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("<html>ok</html>", { status: options?.assetStatus ?? 200 });
      },
    },
    SITE_ORIGIN: "https://nacho3.org",
    STAFF_KEY: "test-staff-key",
  };

  return { env, inserted, deletes };
}

describe("edge benchmark monitor", () => {
  it("passes deterministic edge scoring canary", () => {
    const res = runEdgeScoringCanary();
    expect(res.ok).toBe(true);
  });

  it("records healthy cron check and prunes 90-day retention", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { env, inserted, deletes } = makeFakeEnv();
    const record = await runMonitorCheck(env, "cron");
    spy.mockRestore();

    expect(record.status).toBe("ok");
    expect(record.d1_ok).toBe(1);
    expect(record.flags_ok).toBe(1);
    expect(record.assets_ok).toBe(1);
    expect(record.scoring_ok).toBe(1);
    expect(inserted).toHaveLength(1);
    expect(deletes).toHaveLength(1);
  });

  it("flags fail status when D1 or assets are degraded", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const d1Down = makeFakeEnv({ d1Fail: true });
    const recD1 = await runMonitorCheck(d1Down.env, "cron");
    expect(recD1.status).toBe("fail");
    expect(recD1.d1_ok).toBe(0);

    const assetsDown = makeFakeEnv({ assetStatus: 500 });
    const recAssets = await runMonitorCheck(assetsDown.env, "cron");
    expect(recAssets.status).toBe("fail");
    expect(recAssets.assets_ok).toBe(0);
    spy.mockRestore();
  });

  it("serves /api/health, /api/monitor, and enforces auth on /__gate/monitor/run", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { env } = makeFakeEnv();

    const denied = await handleMonitorRoutes(
      new Request("https://nacho3.org/__gate/monitor/run", { method: "POST" }),
      env,
      new URL("https://nacho3.org/__gate/monitor/run"),
      [],
    );
    expect(denied?.status).toBe(403);

    const trigger = await handleMonitorRoutes(
      new Request("https://nacho3.org/__gate/monitor/run", {
        method: "POST",
        headers: { "x-staff-key": "test-staff-key" },
      }),
      env,
      new URL("https://nacho3.org/__gate/monitor/run"),
      [],
    );
    expect(trigger?.status).toBe(200);

    const health = await handleMonitorRoutes(
      new Request("https://nacho3.org/api/health"),
      env,
      new URL("https://nacho3.org/api/health"),
      [],
    );
    expect(health?.status).toBe(200);
    const healthJson = (await health?.json()) as { status: string; checks: { d1: boolean } };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.checks.d1).toBe(true);

    const monitor = await handleMonitorRoutes(
      new Request("https://nacho3.org/api/monitor"),
      env,
      new URL("https://nacho3.org/api/monitor"),
      [],
    );
    expect(monitor?.status).toBe(200);
    const monitorJson = (await monitor?.json()) as { totalRuns: number; passRatePct: number };
    expect(monitorJson.totalRuns).toBe(1);
    expect(monitorJson.passRatePct).toBe(100);
    spy.mockRestore();
  });
});
