"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { getDomains, type BenchmarkStatus, type DirectoryBenchmark } from "@/lib/benchmarks";

type SortBy = "newest" | "oldest" | "name" | "domain";
type StatusFilter = "all" | BenchmarkStatus;

function subscribeDirSearch(cb: () => void) {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}

const getDirSearchSnapshot = () => window.location.search;
const getDirSearchServerSnapshot = () => "";

const STATUS_LABEL: Record<BenchmarkStatus, string> = {
  dynamic: "Dynamic",
  active: "Active",
  standard: "Standard",
  saturated: "Saturated",
  historical: "Historical",
};

const STATUS_STYLE: Record<BenchmarkStatus, string> = {
  dynamic: "text-accent font-semibold",
  active: "text-ink",
  standard: "text-muted",
  saturated: "text-quiet",
  historical: "text-quiet",
};

const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

export default function BenchmarkDirectory({ benchmarks }: { benchmarks: DirectoryBenchmark[] }) {
  const urlSearch = useSyncExternalStore(subscribeDirSearch, getDirSearchSnapshot, getDirSearchServerSnapshot);
  const [queryOverride, setQueryOverride] = useState<{ forSearch: string; value: string } | null>(null);
  const urlQuery = useMemo(() => {
    const q = new URLSearchParams(urlSearch.startsWith("?") ? urlSearch.slice(1) : urlSearch).get("q");
    return q ?? "";
  }, [urlSearch]);
  const query = queryOverride && queryOverride.forSearch === urlSearch ? queryOverride.value : urlQuery;
  const [domain, setDomain] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortBy>("newest");
  const [suiteWeights, setSuiteWeights] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState(false);

  const domains = useMemo(() => getDomains(benchmarks), [benchmarks]);
  const byId = useMemo(() => new Map(benchmarks.map((b) => [b.id, b])), [benchmarks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return benchmarks
      .filter((b) => domain === "all" || b.domain === domain)
      .filter((b) => status === "all" || b.status === status)
      .filter(
        (b) =>
          !q ||
          b.name.toLowerCase().includes(q) ||
          b.creator.toLowerCase().includes(q) ||
          b.domain.toLowerCase().includes(q) ||
          b.measures.toLowerCase().includes(q) ||
          b.metric.toLowerCase().includes(q) ||
          (b.harness?.toLowerCase().includes(q) ?? false),
      )
      .sort((a, b) => {
        if (sort === "newest") return b.year - a.year || a.name.localeCompare(b.name);
        if (sort === "oldest") return a.year - b.year || a.name.localeCompare(b.name);
        if (sort === "name") return a.name.localeCompare(b.name);
        return a.domain.localeCompare(b.domain) || b.year - a.year;
      });
  }, [benchmarks, query, domain, status, sort]);

  const selected = useMemo(
    () =>
      Object.entries(suiteWeights)
        .map(([id, weight]) => ({ item: byId.get(id), weight }))
        .filter((x): x is { item: DirectoryBenchmark; weight: number } => Boolean(x.item)),
    [suiteWeights, byId],
  );

  const totalWeight = selected.reduce((sum, s) => sum + (s.weight > 0 ? s.weight : 0), 0);

  function toggleSuite(id: string) {
    setCopied(false);
    setSuiteWeights((prev) => {
      const next = { ...prev };
      if (id in next) delete next[id];
      else next[id] = 1;
      return next;
    });
  }

  function updateWeight(id: string, raw: string) {
    setCopied(false);
    const parsed = Number(raw);
    const val = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    setSuiteWeights((prev) => ({ ...prev, [id]: val }));
  }

  function suiteJson(): string {
    const payload = {
      name: "personal-baking-soda-suite",
      created: new Date().toISOString().slice(0, 10),
      benchmarks: selected.map(({ item, weight }) => ({
        id: item.id,
        name: item.name,
        metric: item.metric,
        weight: totalWeight > 0 ? Number((weight / totalWeight).toFixed(4)) : 0,
        harness: item.harness ?? null,
        url: item.url,
      })),
    };
    return JSON.stringify(payload, null, 2);
  }

  async function copySuite() {
    try {
      await navigator.clipboard.writeText(suiteJson());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }

  function downloadSuite() {
    const blob = new Blob([suiteJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "suite.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQueryOverride({ forSearch: urlSearch, value: e.target.value })}
          placeholder="Search by name, creator, domain, metric, or harness"
          aria-label="Search benchmarks"
          className={`${control} w-full sm:w-80`}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          aria-label="Filter by status"
          className={control}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="dynamic">Dynamic (contamination-resistant)</option>
          <option value="standard">Standard</option>
          <option value="saturated">Saturated</option>
          <option value="historical">Historical</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortBy)}
          aria-label="Sort benchmarks"
          className={control}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">Name A to Z</option>
          <option value="domain">Domain</option>
        </select>
        <span className="ml-auto text-sm text-quiet">
          Showing {filtered.length} of {benchmarks.length} benchmarks
        </span>
      </div>

      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by domain">
        <button
          type="button"
          onClick={() => setDomain("all")}
          aria-pressed={domain === "all"}
          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs shadow-border ${
            domain === "all" ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
          }`}
        >
          All ({benchmarks.length})
        </button>
        {domains.map((d) => (
          <button
            type="button"
            key={d.name}
            onClick={() => setDomain(d.name)}
            aria-pressed={domain === d.name}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs shadow-border ${
              domain === d.name ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
            }`}
          >
            {d.name} ({d.count})
          </button>
        ))}
      </div>

      {selected.length === 0 ? (
        <p className="mb-6 text-xs text-quiet">
          Pick any AI benchmark with &ldquo;+ Suite&rdquo; to export a starter <code>suite.json</code> for your own
          evaluations.
        </p>
      ) : (
        <section
          aria-label="Personal benchmark suite builder"
          className="mb-6 rounded-[10px] bg-card p-4 shadow-border"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                Personal suite ({selected.length} {selected.length === 1 ? "benchmark" : "benchmarks"})
              </h3>
              <p className="text-xs text-muted">
                Set relative weights below. Normalized shares export into a starter <code>suite.json</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copySuite}
                className="h-8 cursor-pointer rounded-md bg-card px-2.5 text-xs text-ink shadow-border hover:shadow-border-hover"
              >
                {copied ? "Copied" : "Copy JSON"}
              </button>
              <button
                type="button"
                onClick={downloadSuite}
                className="h-8 cursor-pointer rounded-md bg-accent px-3 text-xs font-semibold text-paper hover:opacity-90"
              >
                Download suite.json
              </button>
              <button
                type="button"
                onClick={() => {
                  setSuiteWeights({});
                  setCopied(false);
                }}
                className="h-8 cursor-pointer rounded-md px-2 text-xs text-quiet hover:text-ink"
              >
                Clear
              </button>
            </div>
          </div>

          <ul className="mt-3 divide-y divide-line border-t border-line text-xs">
            {selected.map(({ item, weight }) => {
              const pct = totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0;
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="font-medium text-ink">{item.name}</span>
                  <span className="text-quiet">{item.metric}</span>
                  <div className="ml-auto flex items-center gap-2">
                    <label htmlFor={`w-${item.id}`} className="text-quiet">
                      Weight
                    </label>
                    <input
                      id={`w-${item.id}`}
                      type="number"
                      min="0"
                      step="0.5"
                      value={weight}
                      onChange={(e) => updateWeight(item.id, e.target.value)}
                      className="h-7 w-16 rounded bg-paper px-2 text-right shadow-border outline-none"
                    />
                    <span className="w-10 text-right text-accent">{pct}%</span>
                    <button
                      type="button"
                      onClick={() => toggleSuite(item.id)}
                      className="cursor-pointer px-1 text-quiet hover:text-error"
                      aria-label={`Remove ${item.name} from suite`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-[10px] bg-card p-8 text-center text-sm text-quiet shadow-border">
          No benchmarks match these filters.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((b) => {
            const inSuite = b.id in suiteWeights;
            return (
              <article key={b.id} className="flex flex-col rounded-[10px] bg-card p-5 shadow-border">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-quiet">
                    {b.domain} · {b.year}
                  </span>
                  <span className={STATUS_STYLE[b.status]}>{STATUS_LABEL[b.status]}</span>
                </div>

                <h3 className="mt-2 font-semibold">
                  <a
                    href={b.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-accent"
                  >
                    {b.name} <span className="text-quiet">↗</span>
                  </a>
                </h3>
                <p className="text-xs text-quiet">{b.creator}</p>

                <p className="mt-3 text-sm text-muted">{b.measures}</p>

                <dl className="mt-4 space-y-1 border-t border-line pt-3 text-xs">
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-quiet">Metric</dt>
                    <dd className="text-ink">{b.metric}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-quiet">Scale</dt>
                    <dd className="text-muted">{b.scale}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-quiet">License</dt>
                    <dd className="text-muted">{b.license}</dd>
                  </div>
                  {b.harness && (
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 text-quiet">Harness</dt>
                      <dd className="text-muted">{b.harness}</dd>
                    </div>
                  )}
                </dl>

                <p className="mt-3 text-xs text-muted">
                  <span className="font-semibold text-ink">Watch out:</span> {b.limitation}
                </p>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
                  <a
                    href={b.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    Source ↗
                  </a>
                  {b.aiRunnable && (
                    <button
                      type="button"
                      onClick={() => toggleSuite(b.id)}
                      aria-pressed={inSuite}
                      className={`cursor-pointer rounded px-2.5 py-1 text-xs ${
                        inSuite
                          ? "bg-accent font-semibold text-paper"
                          : "bg-paper text-muted shadow-border hover:text-ink"
                      }`}
                    >
                      {inSuite ? "In suite" : "+ Suite"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
