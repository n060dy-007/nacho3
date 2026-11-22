"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, useSyncExternalStore } from "react";
import ScoreVsCost, { valueFinding } from "@/components/ScoreVsCost";
import type { DirectoryBenchmark } from "@/lib/benchmarks";
import type { Benchmark, Model, RankedModel } from "@/lib/data";
import { getOccupationFamilies } from "@/lib/occupations";
import {
  buildOccupationSuiteJson,
  CUSTOM_ROLE_ID,
  decodeProfileParams,
  encodeProfileParams,
  filterPersonalModels,
  normalizeWeights,
  roleWeightsMap,
  scoreModelsForWeights,
  type AccessFilter,
  type OccupationProfile,
  type PersonalRankedModel,
  type ProfileState,
} from "@/lib/scoring";

type SortKey = "rank" | "rankDelta" | "name" | "personalScore" | "blendedPrice" | "context" | string;
type Sort = { key: SortKey; dir: 1 | -1 };

const URL_EVENT = "nacho3-occupation-url";
const ASCENDING_FIRST = new Set<SortKey>(["name", "rank", "blendedPrice"]);
const fmtCtx = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${Math.round(n / 1000)}K`);
const fmtPrice = (n: number) => `$${n.toFixed(2)}`;
const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

function subscribeSearch(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener(URL_EVENT, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(URL_EVENT, cb);
  };
}

const getSearchSnapshot = () => window.location.search;
const getSearchServerSnapshot = () => "";

function SortTh({
  k,
  sort,
  onToggle,
  children,
  className = "",
}: {
  k: SortKey;
  sort: Sort;
  onToggle: (k: SortKey) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const active = sort.key === k;
  return (
    <th
      scope="col"
      className={`px-2 py-2.5 align-top font-normal ${className}`}
      aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onToggle(k)}
        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap hover:text-ink ${
          active ? "text-ink" : ""
        }`}
      >
        {children}
        <span className={`text-[10px] ${active ? "" : "opacity-30"}`}>{active && sort.dir === 1 ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}

function getRowSortValue(m: PersonalRankedModel, key: SortKey): string | number {
  if (key === "name") return m.name.toLowerCase();
  if (key === "rank") return m.personalRank;
  if (key === "rankDelta") return m.rankDelta;
  if (key === "personalScore") return m.personalScore;
  if (key === "blendedPrice") return m.blendedPrice;
  if (key === "context") return m.context;
  return m.scores[key] ?? -1;
}

export default function OccupationScorer({
  models,
  benchmarks,
  occupations,
  directoryBenchmarks,
}: {
  models: Model[];
  benchmarks: Benchmark[];
  occupations: OccupationProfile[];
  directoryBenchmarks: DirectoryBenchmark[];
}) {
  const urlSearch = useSyncExternalStore(subscribeSearch, getSearchSnapshot, getSearchServerSnapshot);
  const [override, setOverride] = useState<{ forSearch: string; profile: ProfileState } | null>(null);
  const [roleQuery, setRoleQuery] = useState("");
  const [familyFilter, setFamilyFilter] = useState("all");
  const [showAllCols, setShowAllCols] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "personalScore", dir: -1 });

  const profile = useMemo(
    () =>
      override && override.forSearch === urlSearch
        ? override.profile
        : decodeProfileParams(urlSearch, occupations, benchmarks, "software-developer"),
    [override, urlSearch, occupations, benchmarks],
  );

  const families = useMemo(() => getOccupationFamilies(occupations), [occupations]);
  const directoryById = useMemo(
    () => new Map(directoryBenchmarks.map((b) => [b.id, b])),
    [directoryBenchmarks],
  );
  const selectedRole = useMemo(
    () => occupations.find((o) => o.id === profile.roleId),
    [occupations, profile.roleId],
  );

  const visibleOccupations = useMemo(() => {
    const q = roleQuery.trim().toLowerCase();
    return occupations
      .filter((o) => familyFilter === "all" || o.family === familyFilter)
      .filter(
        (o) =>
          !q ||
          o.title.toLowerCase().includes(q) ||
          o.soc.toLowerCase().includes(q) ||
          o.family.toLowerCase().includes(q) ||
          o.summary.toLowerCase().includes(q) ||
          o.tasks.some((t) => t.toLowerCase().includes(q)),
      );
  }, [occupations, familyFilter, roleQuery]);

  function updateLocalProfile(next: ProfileState) {
    setCopiedLink(false);
    setOverride({ forSearch: urlSearch, profile: next });
  }

  function commitUrlProfile(next: ProfileState) {
    setCopiedLink(false);
    const nextSearch = encodeProfileParams(next, occupations, benchmarks);
    setOverride({ forSearch: nextSearch, profile: next });
    try {
      window.history.replaceState(null, "", `${window.location.pathname}${nextSearch}${window.location.hash}`);
      window.dispatchEvent(new Event(URL_EVENT));
    } catch {
      // Ignore history throttling in restricted environments.
    }
  }

  function selectRole(role: OccupationProfile) {
    commitUrlProfile({
      ...profile,
      roleId: role.id,
      weights: roleWeightsMap(role, benchmarks),
    });
  }

  function selectCustomRole() {
    commitUrlProfile({
      ...profile,
      roleId: CUSTOM_ROLE_ID,
    });
  }

  function updateWeight(benchmarkId: string, val: number) {
    const clamped = Number.isFinite(val) ? Math.max(0, Math.min(100, Math.round(val))) : 0;
    updateLocalProfile({
      ...profile,
      weights: { ...profile.weights, [benchmarkId]: clamped },
    });
  }

  function resetRoleWeights() {
    if (!selectedRole) return;
    commitUrlProfile({
      ...profile,
      weights: roleWeightsMap(selectedRole, benchmarks),
    });
  }

  function setEqualWeights() {
    const equal: Record<string, number> = {};
    for (const b of benchmarks) equal[b.id] = 10;
    updateLocalProfile({ ...profile, weights: equal });
  }

  async function copyShareLink() {
    const nextSearch = encodeProfileParams(profile, occupations, benchmarks);
    commitUrlProfile(profile);
    try {
      const url = `${window.location.origin}${window.location.pathname}${nextSearch}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures in headless or restricted contexts.
    }
  }

  function downloadSuite() {
    const suiteText = buildOccupationSuiteJson(
      selectedRole?.title ?? "Custom role",
      selectedRole?.soc ?? null,
      profile.weights,
      benchmarks,
      directoryById,
    );
    const blob = new Blob([suiteText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedRole ? selectedRole.id : "custom"}-suite.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const shares = useMemo(() => normalizeWeights(profile.weights, benchmarks), [profile.weights, benchmarks]);
  const totalRawWeight = useMemo(
    () => benchmarks.reduce((sum, b) => sum + (profile.weights[b.id] ?? 0), 0),
    [benchmarks, profile.weights],
  );

  const rankedAll = useMemo(
    () => scoreModelsForWeights(models, benchmarks, profile.weights),
    [models, benchmarks, profile.weights],
  );

  const filteredModels = useMemo(
    () =>
      filterPersonalModels(rankedAll, {
        access: profile.access,
        maxPrice: profile.maxPrice,
        minContext: profile.minContext,
      }),
    [rankedAll, profile.access, profile.maxPrice, profile.minContext],
  );

  const sortedModels = useMemo(() => {
    return [...filteredModels].sort((a, b) => {
      const va = getRowSortValue(a, sort.key);
      const vb = getRowSortValue(b, sort.key);
      if (va < vb) return -1 * sort.dir;
      if (va > vb) return 1 * sort.dir;
      return a.blendedPrice - b.blendedPrice;
    });
  }, [filteredModels, sort]);

  const activeBenchmarks = useMemo(() => {
    const weighted = benchmarks
      .filter((b) => shares[b.id] > 0)
      .sort((a, b) => shares[b.id] - shares[a.id]);
    if (showAllCols) return benchmarks;
    return weighted.length > 0 ? weighted : benchmarks.slice(0, 5);
  }, [benchmarks, shares, showAllCols]);

  const bestInCols = useMemo(() => {
    const pool = filteredModels.length > 0 ? filteredModels : rankedAll;
    const out: Record<string, number> = {
      personalScore: Math.max(...pool.map((m) => m.personalScore)),
    };
    for (const b of activeBenchmarks) {
      out[b.id] = Math.max(...pool.map((m) => m.scores[b.id] ?? 0));
    }
    return out;
  }, [filteredModels, rankedAll, activeBenchmarks]);

  const topPick = filteredModels[0];
  const bestOpen = filteredModels.find((m) => m.open);
  const bestValue =
    filteredModels.length > 0
      ? [...filteredModels].sort((a, b) => b.personalScore / b.blendedPrice - a.personalScore / a.blendedPrice)[0]
      : undefined;

  const chartModels = useMemo<RankedModel[]>(
    () =>
      filteredModels.map((m) => ({
        ...m,
        rank: m.personalRank,
        sodaScore: m.personalScore,
      })),
    [filteredModels],
  );

  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: ASCENDING_FIRST.has(key) ? 1 : -1 },
    );
  const th = { sort, onToggle: toggleSort };

  const formatDelta = (d: number) => (d > 0 ? `+${d} vs general` : d < 0 ? `${d} vs general` : "Same as general rank");

  return (
    <>
      <section id="picker" className="mx-auto max-w-7xl scroll-mt-4 px-4 py-10 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">1. Choose an occupation or custom weights</h2>
            <p className="text-sm text-muted">
              Select a role mapped to O*NET-SOC tasks, then adjust the benchmark sliders for your daily workload.
            </p>
          </div>
          <button
            type="button"
            onClick={selectCustomRole}
            aria-pressed={profile.roleId === CUSTOM_ROLE_ID}
            className={`h-9 cursor-pointer rounded-md px-3 text-xs shadow-border ${
              profile.roleId === CUSTOM_ROLE_ID ? "bg-ink font-semibold text-paper" : "bg-card text-ink hover:shadow-border-hover"
            }`}
          >
            Custom weights
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={roleQuery}
            onChange={(e) => setRoleQuery(e.target.value)}
            placeholder="Search occupations, tasks, or O*NET codes"
            aria-label="Search occupations"
            className={`${control} w-full sm:w-80`}
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by O*NET family">
            <button
              type="button"
              onClick={() => setFamilyFilter("all")}
              aria-pressed={familyFilter === "all"}
              className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs shadow-border ${
                familyFilter === "all" ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
              }`}
            >
              All ({occupations.length})
            </button>
            {families.map((f) => (
              <button
                type="button"
                key={f.name}
                onClick={() => setFamilyFilter(f.name)}
                aria-pressed={familyFilter === f.name}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs shadow-border ${
                  familyFilter === f.name ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
                }`}
              >
                {f.name} ({f.count})
              </button>
            ))}
          </div>
        </div>

        {visibleOccupations.length === 0 ? (
          <div className="mb-6 rounded-[10px] bg-card p-6 text-center text-sm text-quiet shadow-border">
            No occupations match &ldquo;{roleQuery}&rdquo;. Use Custom weights to build your own mix.
          </div>
        ) : (
          <div className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {visibleOccupations.map((occ) => {
              const active = profile.roleId === occ.id;
              return (
                <button
                  type="button"
                  key={occ.id}
                  onClick={() => selectRole(occ)}
                  aria-pressed={active}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs shadow-border transition-colors ${
                    active ? "bg-ink text-paper" : "bg-card text-ink hover:shadow-border-hover"
                  }`}
                >
                  <span className="font-medium">{occ.title}</span>
                  <span className={`shrink-0 tabular-nums ${active ? "opacity-80" : "text-quiet"}`}>{occ.soc}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          <article className="flex flex-col rounded-[10px] bg-card p-5 shadow-border">
            {selectedRole ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-accent">
                    {selectedRole.family} · O*NET {selectedRole.soc}
                  </span>
                  <span className="text-quiet">Digital task share: {selectedRole.digitalShare}</span>
                </div>
                <h3 className="mt-2 text-lg font-semibold">{selectedRole.title}</h3>
                <p className="mt-1 text-sm text-muted">{selectedRole.summary}</p>

                <h4 className="mt-5 text-xs font-semibold text-quiet">Core AI-evaluated tasks</h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-muted">
                  {selectedRole.tasks.map((task) => (
                    <li key={task}>{task}</li>
                  ))}
                </ul>

                <div className="mt-5 border-l-2 border-warn pl-3 text-xs">
                  <div className="font-semibold text-ink">What benchmarks miss</div>
                  <p className="mt-1 text-muted">{selectedRole.blindSpots}</p>
                </div>

                <div className="mt-5 border-t border-line pt-4 text-xs">
                  <div className="text-quiet">Directory benchmarks to add to your local eval</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedRole.recommendedBenchmarks.map((recId) => {
                      const entry = directoryById.get(recId);
                      return (
                        <Link
                          key={recId}
                          href="/benchmarks#directory"
                          className="rounded bg-paper px-2 py-1 text-ink shadow-border hover:text-accent"
                        >
                          {entry ? entry.name : recId} →
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-accent">
                  <span>Custom weighting</span>
                  <span className="text-quiet">User-defined</span>
                </div>
                <h3 className="mt-2 text-lg font-semibold">Custom personal profile</h3>
                <p className="mt-1 text-sm text-muted">
                  Adjust the sliders on the right to weight benchmarks to your own daily tasks, or select any O*NET
                  occupation above as a starting baseline.
                </p>
                <div className="mt-5 border-l-2 border-warn pl-3 text-xs">
                  <div className="font-semibold text-ink">Note on interpretation</div>
                  <p className="mt-1 text-muted">
                    Weighted scores only reflect tested capabilities. Export a starter suite.json to add private tests
                    from your own repository or work samples.
                  </p>
                </div>
              </>
            )}
          </article>

          <section aria-label="Benchmark weights" className="rounded-[10px] bg-card p-5 shadow-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">Benchmark weights</h3>
                <p className="text-xs text-muted">
                  Values normalize automatically ({totalRawWeight} raw points across{" "}
                  {benchmarks.filter((b) => shares[b.id] > 0).length} active tests).
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {selectedRole && (
                  <button
                    type="button"
                    onClick={resetRoleWeights}
                    className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                  >
                    Reset defaults
                  </button>
                )}
                <button
                  type="button"
                  onClick={setEqualWeights}
                  className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                >
                  Equal weights
                </button>
                <button
                  type="button"
                  onClick={copyShareLink}
                  className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
                >
                  {copiedLink ? "Copied" : "Copy share link"}
                </button>
                <button
                  type="button"
                  onClick={downloadSuite}
                  className="h-8 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
                >
                  Download suite.json
                </button>
              </div>
            </div>

            {totalRawWeight === 0 && (
              <p role="alert" className="mt-3 rounded border border-warn/40 px-3 py-2 text-xs text-warn">
                All benchmark weights are zero. Raise at least one slider to compute Personal Scores.
              </p>
            )}

            <div className="mt-4 space-y-2.5">
              {benchmarks.map((b) => {
                const raw = profile.weights[b.id] ?? 0;
                const pct = Math.round(shares[b.id] * 100);
                return (
                  <div key={b.id} className="grid grid-cols-[128px_1fr_76px] items-center gap-3 text-xs sm:grid-cols-[164px_1fr_84px]">
                    <label htmlFor={`slider-${b.id}`} className="truncate">
                      <span className={raw > 0 ? "font-medium text-ink" : "text-quiet"}>{b.short}</span>
                      <span className="ml-1.5 hidden text-[11px] text-quiet sm:inline">{b.category}</span>
                    </label>
                    <input
                      id={`slider-${b.id}`}
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={raw}
                      onChange={(e) => updateWeight(b.id, Number(e.target.value))}
                      aria-label={`${b.name} weight`}
                      className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                    />
                    <span className="text-right tabular-nums">
                      <span className={pct > 0 ? "font-semibold text-accent" : "text-quiet"}>{pct}%</span>{" "}
                      <span className="text-[11px] text-quiet">({raw})</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </section>

      <section id="scores" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">2. Personal model scores</h2>
            <p className="text-sm text-muted">
              Ranked for <strong className="text-ink">{selectedRole ? selectedRole.title : "Custom weights"}</strong>.
              Δ compares personal rank against the general Soda Score leaderboard.
            </p>
          </div>
          <p className="text-xs text-quiet">
            {filteredModels.length} of {models.length} models shown
          </p>
        </div>

        <dl className="mb-6 grid grid-cols-1 border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-line">
          <div className="py-4 sm:px-5 sm:first:pl-0">
            <dt className="text-xs text-quiet">Top for {selectedRole ? selectedRole.title : "your weights"}</dt>
            <dd className="mt-1 font-semibold">{topPick ? topPick.name : "No match"}</dd>
            <dd className="text-xs text-muted">
              {topPick
                ? `Personal ${topPick.personalScore.toFixed(1)} (${formatDelta(topPick.rankDelta)})`
                : "Relax filters below"}
            </dd>
          </div>
          <div className="border-t border-line py-4 sm:border-t-0 sm:px-5">
            <dt className="text-xs text-quiet">Best open-weights match</dt>
            <dd className="mt-1 font-semibold">{bestOpen ? bestOpen.name : "None in filter"}</dd>
            <dd className="text-xs text-muted">
              {bestOpen
                ? `Personal ${bestOpen.personalScore.toFixed(1)} · ${fmtPrice(bestOpen.blendedPrice)}/1M`
                : "Set access to All or Open weights"}
            </dd>
          </div>
          <div className="border-t border-line py-4 sm:border-t-0 sm:px-5">
            <dt className="text-xs text-quiet">Best score per dollar</dt>
            <dd className="mt-1 font-semibold">{bestValue ? bestValue.name : "No match"}</dd>
            <dd className="text-xs text-muted">
              {bestValue
                ? `Personal ${bestValue.personalScore.toFixed(1)} · ${fmtPrice(bestValue.blendedPrice)}/1M`
                : "Relax filters below"}
            </dd>
          </div>
        </dl>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-md bg-card p-1 text-sm shadow-border"
            role="group"
            aria-label="Filter by weights access"
          >
            {(["all", "open", "closed"] as AccessFilter[]).map((a) => (
              <button
                type="button"
                key={a}
                onClick={() => updateLocalProfile({ ...profile, access: a })}
                aria-pressed={profile.access === a}
                className={`cursor-pointer rounded px-3 py-1 ${
                  profile.access === a ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                {a === "all" ? "All" : a === "open" ? "Open weights" : "Proprietary"}
              </button>
            ))}
          </div>

          <select
            value={profile.maxPrice === null ? "any" : String(profile.maxPrice)}
            onChange={(e) => {
              const v = e.target.value;
              updateLocalProfile({ ...profile, maxPrice: v === "any" ? null : Number(v) });
            }}
            aria-label="Filter by maximum price"
            className={control}
          >
            <option value="any">Any price</option>
            <option value="1">{"<= $1.00 / 1M tok"}</option>
            <option value="3">{"<= $3.00 / 1M tok"}</option>
            <option value="10">{"<= $10.00 / 1M tok"}</option>
          </select>

          <select
            value={profile.minContext === null ? "any" : String(profile.minContext)}
            onChange={(e) => {
              const v = e.target.value;
              updateLocalProfile({ ...profile, minContext: v === "any" ? null : Number(v) });
            }}
            aria-label="Filter by minimum context"
            className={control}
          >
            <option value="any">Any context</option>
            <option value="200000">{">= 200K tokens"}</option>
            <option value="1000000">{">= 1M tokens"}</option>
          </select>

          {selectedRole && selectedRole.minContext >= 200000 && profile.minContext === null && (
            <button
              type="button"
              onClick={() => updateLocalProfile({ ...profile, minContext: selectedRole.minContext })}
              className="h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-accent shadow-border hover:shadow-border-hover"
            >
              Role suggests {fmtCtx(selectedRole.minContext)}+ ctx (apply)
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAllCols((v) => !v)}
            className="ml-auto h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-muted shadow-border hover:text-ink"
          >
            {showAllCols
              ? `Active tests (${benchmarks.filter((b) => shares[b.id] > 0).length || 5})`
              : `All ${benchmarks.length} tests`}
          </button>
        </div>

        <div className="overflow-x-auto rounded-[10px] bg-card shadow-border">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line text-left text-quiet">
              <tr>
                <SortTh {...th} k="rank" className="w-10 text-center">
                  #
                </SortTh>
                <SortTh {...th} k="rankDelta" className="w-12 text-center">
                  <span title="Rank change vs. general Soda Score">Δ</span>
                </SortTh>
                <SortTh {...th} k="name">
                  Model
                </SortTh>
                <SortTh {...th} k="personalScore">
                  Personal
                </SortTh>
                {activeBenchmarks.map((b) => {
                  const pct = Math.round(shares[b.id] * 100);
                  return (
                    <SortTh {...th} key={b.id} k={b.id}>
                      <span title={b.name} className="inline-flex flex-col items-start leading-tight">
                        <span>{b.short}</span>
                        {pct > 0 && <span className="text-[11px] text-accent">{pct}%</span>}
                      </span>
                    </SortTh>
                  );
                })}
                <SortTh {...th} k="blendedPrice" className="text-right">
                  $/1M
                </SortTh>
                <SortTh {...th} k="context" className="text-right">
                  Context
                </SortTh>
              </tr>
            </thead>
            <tbody>
              {sortedModels.map((m) => {
                const isExpanded = expandedId === m.id;
                const colCount = 6 + activeBenchmarks.length;
                return (
                  <Fragment key={m.id}>
                    <tr className="border-b border-line last:border-0 hover:bg-track">
                      <td className="px-2 py-2.5 text-center tabular-nums text-quiet">{m.personalRank}</td>
                      <td
                        className={`px-2 py-2.5 text-center text-xs tabular-nums ${
                          m.rankDelta > 0 ? "text-accent" : m.rankDelta < 0 ? "text-warn" : "text-quiet"
                        }`}
                      >
                        {m.rankDelta > 0 ? `▲${m.rankDelta}` : m.rankDelta < 0 ? `▼${Math.abs(m.rankDelta)}` : "·"}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="whitespace-nowrap">{m.name}</div>
                        <div className="flex items-center gap-1 whitespace-nowrap text-[11px] text-quiet">
                          <span>{m.provider} ·</span>
                          <span className={m.open ? "text-accent" : ""}>{m.open ? "open weights" : "proprietary"}</span>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : m.id)}
                            aria-expanded={isExpanded}
                            className="cursor-pointer text-accent hover:underline"
                          >
                            {isExpanded ? "hide" : "details"}
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-semibold tabular-nums ${
                              m.personalScore === bestInCols.personalScore ? "text-accent" : ""
                            }`}
                          >
                            {m.personalScore.toFixed(1)}
                          </span>
                          <div className="h-1 w-12 rounded-full bg-track" aria-hidden>
                            <div className="h-1 rounded-full bg-ink" style={{ width: `${m.personalScore}%` }} />
                          </div>
                        </div>
                      </td>
                      {activeBenchmarks.map((b) => {
                        const v = m.scores[b.id];
                        const top = v === bestInCols[b.id];
                        return (
                          <td
                            key={b.id}
                            className={`px-2 py-2.5 tabular-nums ${top ? "font-semibold text-accent" : "text-muted"}`}
                          >
                            {typeof v === "number" ? v.toFixed(1) : "-"}
                          </td>
                        );
                      })}
                      <td className="px-2 py-2.5 text-right tabular-nums text-muted">{fmtPrice(m.blendedPrice)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-muted">{fmtCtx(m.context)}</td>
                    </tr>
                    {isExpanded && (
                      <tr className="border-b border-line bg-paper/70">
                        <td colSpan={colCount} className="px-4 py-4 text-xs">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                            <span className="font-semibold text-ink">
                              {m.name} calculation: Personal Score {m.personalScore.toFixed(2)}
                            </span>
                            <span className="text-muted">
                              General Soda Score {m.generalScore.toFixed(1)} (Rank #{m.generalRank} → #{m.personalRank}) ·
                              Coverage {m.coverage.scored}/{m.coverage.active} active tests
                            </span>
                          </div>
                          {m.contributions.length === 0 ? (
                            <p className="mt-2 text-quiet">No active weights selected.</p>
                          ) : (
                            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {m.contributions.map((c) => (
                                <div key={c.benchmarkId} className="flex items-center justify-between rounded bg-card px-2.5 py-1.5 shadow-border">
                                  <span className="font-medium text-ink">{c.short}</span>
                                  <span className="tabular-nums text-muted">
                                    {c.score !== null ? c.score.toFixed(1) : "-"} x {Math.round(c.share * 100)}% ={" "}
                                    <strong className="text-accent">{c.contribution.toFixed(2)}</strong>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {sortedModels.length === 0 && (
                <tr>
                  <td colSpan={6 + activeBenchmarks.length} className="px-3 py-10 text-center text-quiet">
                    No models match these price or context constraints.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section id="value" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-12 sm:px-6">
        <h2 className="text-xl font-semibold tracking-tight">{valueFinding(chartModels)}</h2>
        <p className="mb-4 text-sm text-muted">
          Personal Score against blended price for matching models. <span className="text-ink">Ink</span> is proprietary,{" "}
          <span className="text-accent">teal</span> is open weights.
        </p>
        <div className="rounded-[10px] bg-card p-4 shadow-border">
          <ScoreVsCost models={chartModels} scoreLabel="Personal Score" />
        </div>
      </section>
    </>
  );
}
