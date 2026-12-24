"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { MonitorManifest } from "@/lib/manifest";

interface MonitorCheckSet {
  d1: boolean;
  flags: boolean;
  assets: boolean;
  scoring: boolean;
}

interface MonitorRunItem {
  id: string;
  checkedAt: string;
  trigger: "cron" | "manual";
  status: "ok" | "warn" | "fail";
  datasetSha256: string;
  datasetUpdated: string;
  sample: boolean;
  benchmarksCount: number;
  occupationsCount: number;
  checks: MonitorCheckSet;
  latencyMs: number;
}

interface MonitorApiResponse {
  status: "ok" | "warn" | "fail";
  service: string;
  schedule: string;
  timestamp: string;
  currentChecks: MonitorCheckSet;
  passRatePct: number | null;
  totalRuns: number;
  manifest: MonitorManifest | null;
  runs: MonitorRunItem[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function shortHash(hash: string): string {
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 12)}...${hash.slice(-6)}`;
}

function statusPillClass(status: "ok" | "warn" | "fail" | "preview"): string {
  if (status === "ok") return "bg-accent/15 text-accent";
  if (status === "warn") return "bg-warn/15 text-warn";
  if (status === "fail") return "bg-error/15 text-error";
  return "bg-paper text-muted";
}

function statusLabel(status: "ok" | "warn" | "fail" | "preview"): string {
  if (status === "ok") return "Operational";
  if (status === "warn") return "Degraded";
  if (status === "fail") return "Check failed";
  return "Static preview";
}

function historyBarClass(status: "ok" | "warn" | "fail"): string {
  if (status === "ok") return "bg-accent";
  if (status === "warn") return "bg-warn";
  return "bg-error";
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export default function BenchmarkStatusClient({ manifest }: { manifest: MonitorManifest }) {
  const [live, setLive] = useState<MonitorApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/monitor", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get("content-type") ?? "";
        if (!ct.includes("application/json")) return null;
        return (await res.json()) as MonitorApiResponse;
      })
      .then((payload) => {
        if (active && payload && typeof payload.status === "string") {
          setLive(payload);
        }
      })
      .catch(() => {
        if (active) setLive(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function copyDigest(key: string, digest: string) {
    try {
      await navigator.clipboard.writeText(digest);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      setCopiedKey(null);
    }
  }

  const displayStatus: "ok" | "warn" | "fail" | "preview" = live ? live.status : "preview";
  const latestRun = live?.runs[0] ?? null;
  const historyRows = live ? [...live.runs].reverse() : [];
  const checkItems = live
    ? [
        { label: "D1 database", ok: live.currentChecks.d1 },
        { label: "Flagship flags", ok: live.currentChecks.flags },
        { label: "Public assets", ok: live.currentChecks.assets },
        { label: "Edge scoring canary", ok: live.currentChecks.scoring },
      ]
    : [
        { label: "D1 database", ok: null },
        { label: "Flagship flags", ok: null },
        { label: "Public assets", ok: null },
        { label: "Edge scoring canary", ok: null },
      ];

  const fileEntries = Object.entries(manifest.files);

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
      <section className="rounded-[10px] bg-card p-6 shadow-border">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${statusPillClass(displayStatus)}`}>
                {loading ? "Checking edge..." : statusLabel(displayStatus)}
              </span>
              <span className="text-xs text-quiet">
                {live
                  ? `Cloudflare Cron schedule: ${live.schedule}`
                  : "Edge API active on nacho3.org (static build shown here)"}
              </span>
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">Live edge benchmark health</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Every 6 hours a Cloudflare Worker cron checks D1 storage, Flagship rollout flags, public benchmark
              routes, dataset manifest integrity, and a deterministic edge scoring canary.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            <a href="/api/health" className="rounded px-2.5 py-1.5 text-muted shadow-border hover:text-ink">
              /api/health
            </a>
            <a href="/api/monitor" className="rounded px-2.5 py-1.5 text-muted shadow-border hover:text-ink">
              /api/monitor
            </a>
            <a
              href="https://github.com/n060dy-007/nacho3/actions"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded px-2.5 py-1.5 text-accent shadow-border hover:underline"
            >
              CI checks ↗
            </a>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {checkItems.map((item) => (
            <div key={item.label} className="rounded-md bg-paper p-3.5 shadow-border">
              <div className="text-xs text-quiet">{item.label}</div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  item.ok === true ? "text-accent" : item.ok === false ? "text-error" : "text-muted"
                }`}
              >
                {item.ok === true ? "Passing" : item.ok === false ? "Failing" : "Live on edge"}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">Recent Cloudflare Cron checks</h3>
            <span className="text-xs text-quiet">
              {live
                ? live.totalRuns > 0
                  ? `${live.totalRuns} recorded runs · ${live.passRatePct ?? 0}% passing`
                  : "No cron runs recorded yet (next scheduled at 00/06/12/18 UTC)"
                : "History populates from D1 monitor_runs on nacho3.org"}
            </span>
          </div>

          {historyRows.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5" role="list" aria-label="Monitor run history">
              {historyRows.map((run) => (
                <div
                  key={run.id}
                  role="listitem"
                  title={`${formatTimestamp(run.checkedAt)} · ${run.status.toUpperCase()} · ${run.trigger} · ${run.latencyMs}ms`}
                  className={`h-7 w-3 rounded-sm ${historyBarClass(run.status)}`}
                />
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted">
              {latestRun
                ? `Last run: ${formatTimestamp(latestRun.checkedAt)}`
                : "Waiting for the first recorded run in D1. Trigger manually with staff access or wait for the next 6-hour cron window."}
            </p>
          )}
          {latestRun && (
            <p className="mt-2 text-xs text-quiet">
              Latest check: {formatTimestamp(latestRun.checkedAt)} ({latestRun.trigger}, {latestRun.latencyMs} ms)
            </p>
          )}
        </div>
      </section>

      <section className="rounded-[10px] bg-card p-6 shadow-border">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Cryptographic dataset manifest</h2>
            <p className="mt-1 text-sm text-muted">
              Reproducible SHA-256 hashes generated at build time from the checked-in <code>data/</code> directory.
              External PRs are verified against these hashes by <code>scripts/benchmark_monitor.py</code> in CI.
            </p>
          </div>
          <a
            href="/monitor-manifest.json"
            className="text-xs text-accent hover:underline"
          >
            monitor-manifest.json ↗
          </a>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-paper px-4 py-3 text-xs shadow-border">
          <div className="min-w-0">
            <span className="text-quiet">Combined dataset SHA-256: </span>
            <code className="break-all text-ink">{manifest.datasetSha256}</code>
          </div>
          <button
            type="button"
            onClick={() => copyDigest("combined", manifest.datasetSha256)}
            className="shrink-0 cursor-pointer rounded px-2 py-1 text-accent shadow-border hover:bg-card"
          >
            {copiedKey === "combined" ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-quiet">
                <th className="py-2 pr-4 font-medium">File</th>
                <th className="py-2 pr-4 font-medium">Size</th>
                <th className="py-2 pr-4 font-medium">SHA-256</th>
                <th className="py-2 text-right font-medium">Copy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {fileEntries.map(([file, meta]) => (
                <tr key={file}>
                  <td className="py-2.5 pr-4 font-mono text-ink">{file}</td>
                  <td className="py-2.5 pr-4 text-muted">{formatBytes(meta.bytes)}</td>
                  <td className="py-2.5 pr-4 font-mono text-muted" title={meta.sha256}>
                    {shortHash(meta.sha256)}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => copyDigest(file, meta.sha256)}
                      className="cursor-pointer text-accent hover:underline"
                    >
                      {copiedKey === file ? "Copied" : "Copy"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <article className="rounded-[10px] bg-card p-5 shadow-border">
          <h3 className="text-sm font-semibold">Deterministic graders ({manifest.counts.graders})</h3>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Every local run grades outputs deterministically with{" "}
            {manifest.graders.map((g, idx) => (
              <span key={g}>
                <code>{g}</code>
                {idx < manifest.graders.length - 1 ? ", " : "."}
              </span>
            ))}
          </p>
        </article>
        <article className="rounded-[10px] bg-card p-5 shadow-border">
          <h3 className="text-sm font-semibold">Sample vs verified mode</h3>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Current mode is <strong className="text-ink">{manifest.sample ? "sample" : "verified"}</strong> (updated{" "}
            {manifest.updated}). When <code>sample</code> switches to <code>false</code>, CI blocks any model score
            lacking version, prompt hash, seed, and timestamp provenance.
          </p>
        </article>
        <article className="rounded-[10px] bg-card p-5 shadow-border">
          <h3 className="text-sm font-semibold">Audit &amp; trace locally</h3>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Inspect raw input-to-output run records, latency splits, and style signals in{" "}
            <Link href="/pipeline" className="text-accent hover:underline">
              /pipeline
            </Link>{" "}
            without uploading prompts to any server.
          </p>
        </article>
      </section>
    </div>
  );
}
