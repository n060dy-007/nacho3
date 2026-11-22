"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Benchmark, RankedModel } from "@/lib/data";
import { roleWeightsMap, scoreModelsForWeights, type OccupationProfile } from "@/lib/scoring";

type SortKey = "rank" | "rankDelta" | "name" | "score" | "blendedPrice" | "context" | string;
type Sort = { key: SortKey; dir: 1 | -1 };
type Access = "all" | "open" | "closed";

type DisplayRow = {
  id: string;
  name: string;
  provider: string;
  open: boolean;
  rank: number;
  rankDelta: number;
  score: number;
  blendedPrice: number;
  context: number;
  scores: Record<string, number>;
};

const CORE_FIVE_IDS = new Set(["bsr", "swe_bench_verified", "mmlu_pro", "gpqa_diamond", "ruler"]);
const fmtCtx = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${Math.round(n / 1000)}K`);
const fmtPrice = (n: number) => `$${n.toFixed(2)}`;
const ASCENDING_FIRST = new Set<SortKey>(["name", "rank", "blendedPrice"]);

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

const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

export default function Leaderboard({
  models,
  benchmarks,
  occupations = [],
}: {
  models: RankedModel[];
  benchmarks: Benchmark[];
  occupations?: OccupationProfile[];
}) {
  const [roleId, setRoleId] = useState("general");
  const [showAllCols, setShowAllCols] = useState(false);
  const [query, setQuery] = useState("");
  const [access, setAccess] = useState<Access>("all");
  const [provider, setProvider] = useState("all");
  const [sort, setSort] = useState<Sort>({ key: "score", dir: -1 });

  const providers = useMemo(() => Array.from(new Set(models.map((m) => m.provider))).sort(), [models]);

  const occupationGroups = useMemo(() => {
    const groups = new Map<string, OccupationProfile[]>();
    for (const o of occupations) {
      const list = groups.get(o.family) ?? [];
      list.push(o);
      groups.set(o.family, list);
    }
    return Array.from(groups, ([family, items]) => ({ family, items }));
  }, [occupations]);

  const selectedRole = useMemo(
    () => (roleId === "general" ? undefined : occupations.find((o) => o.id === roleId)),
    [roleId, occupations],
  );

  const visibleBenchmarks = useMemo(() => {
    if (selectedRole) {
      return [...benchmarks]
        .filter((b) => (selectedRole.weights[b.id] ?? 0) > 0)
        .sort((a, b) => (selectedRole.weights[b.id] ?? 0) - (selectedRole.weights[a.id] ?? 0));
    }
    if (showAllCols || benchmarks.length <= 5) return benchmarks;
    const core = benchmarks.filter((b) => CORE_FIVE_IDS.has(b.id));
    return core.length > 0 ? core : benchmarks.slice(0, 5);
  }, [benchmarks, selectedRole, showAllCols]);

  const activeRows = useMemo<DisplayRow[]>(() => {
    if (!selectedRole) {
      return models.map((m) => ({
        id: m.id,
        name: m.name,
        provider: m.provider,
        open: m.open,
        rank: m.rank,
        rankDelta: 0,
        score: m.sodaScore,
        blendedPrice: m.blendedPrice,
        context: m.context,
        scores: m.scores,
      }));
    }
    const personal = scoreModelsForWeights(models, benchmarks, roleWeightsMap(selectedRole, benchmarks));
    return personal.map((m) => ({
      id: m.id,
      name: m.name,
      provider: m.provider,
      open: m.open,
      rank: m.personalRank,
      rankDelta: m.rankDelta,
      score: m.personalScore,
      blendedPrice: m.blendedPrice,
      context: m.context,
      scores: m.scores,
    }));
  }, [models, benchmarks, selectedRole]);

  const best = useMemo(() => {
    const out: Record<string, number> = { score: Math.max(...activeRows.map((m) => m.score)) };
    for (const b of visibleBenchmarks) out[b.id] = Math.max(...activeRows.map((m) => m.scores[b.id] ?? 0));
    return out;
  }, [activeRows, visibleBenchmarks]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const val = (m: DisplayRow): string | number => {
      if (sort.key === "name") return m.name.toLowerCase();
      if (sort.key === "rank") return m.rank;
      if (sort.key === "rankDelta") return m.rankDelta;
      if (sort.key === "score") return m.score;
      if (sort.key === "blendedPrice") return m.blendedPrice;
      if (sort.key === "context") return m.context;
      return m.scores[sort.key] ?? -1;
    };
    return activeRows
      .filter((m) => access === "all" || (access === "open") === m.open)
      .filter((m) => provider === "all" || m.provider === provider)
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q))
      .sort((a, b) => {
        const va = val(a);
        const vb = val(b);
        return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
      });
  }, [activeRows, query, access, provider, sort]);

  const toggle = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: ASCENDING_FIRST.has(key) ? 1 : -1 },
    );
  const th = { sort, onToggle: toggle };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {occupations.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="lb-occupation" className="text-xs text-quiet">
              Score for:
            </label>
            <select
              id="lb-occupation"
              value={roleId}
              onChange={(e) => {
                setRoleId(e.target.value);
                setSort({ key: "score", dir: -1 });
              }}
              aria-label="Score for occupation"
              className={control}
            >
              <option value="general">General (Soda Score)</option>
              {occupationGroups.map((g) => (
                <optgroup key={g.family} label={g.family}>
                  {g.items.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search models or providers"
          aria-label="Search models"
          className={`${control} w-full sm:w-56`}
        />
        <div
          className="inline-flex rounded-md bg-card p-1 text-sm shadow-border"
          role="group"
          aria-label="Filter by weights access"
        >
          {(["all", "open", "closed"] as Access[]).map((a) => (
            <button
              type="button"
              key={a}
              onClick={() => setAccess(a)}
              aria-pressed={access === a}
              className={`cursor-pointer rounded px-3 py-1 ${
                access === a ? "bg-ink text-paper" : "text-muted hover:text-ink"
              }`}
            >
              {a === "all" ? "All" : a === "open" ? "Open weights" : "Proprietary"}
            </button>
          ))}
        </div>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          aria-label="Filter by provider"
          className={control}
        >
          <option value="all">All providers</option>
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        {!selectedRole && benchmarks.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAllCols((v) => !v)}
            className="h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-muted shadow-border hover:text-ink"
          >
            {showAllCols ? "Core 5" : `All ${benchmarks.length} tests`}
          </button>
        )}
        <span className="ml-auto text-sm text-quiet">
          {rows.length} of {models.length} models
        </span>
      </div>

      {selectedRole && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-card px-3 py-2 text-xs shadow-border">
          <span className="text-muted">
            Weighted for <strong className="text-ink">{selectedRole.title}</strong> ({selectedRole.soc}):{" "}
            {visibleBenchmarks.map((b) => `${b.short} ${selectedRole.weights[b.id]}%`).join(", ")}.
          </span>
          <Link href={`/occupations?role=${selectedRole.id}`} className="text-accent hover:underline">
            Customize weights →
          </Link>
        </div>
      )}

      <div className="overflow-x-auto rounded-[10px] bg-card shadow-border">
        <table className="w-full text-[13px]">
          <thead className="border-b border-line text-left text-quiet">
            <tr>
              <SortTh {...th} k="rank" className="w-10 text-center">
                #
              </SortTh>
              {selectedRole && (
                <SortTh {...th} k="rankDelta" className="w-12 text-center">
                  <span title="Rank shift vs. general Soda Score">Δ</span>
                </SortTh>
              )}
              <SortTh {...th} k="name">
                Model
              </SortTh>
              <SortTh {...th} k="score">
                {selectedRole ? "Personal" : "Soda Score"}
              </SortTh>
              {visibleBenchmarks.map((b) => (
                <SortTh {...th} key={b.id} k={b.id}>
                  <span title={b.name} className="inline-flex flex-col items-start leading-tight">
                    <span>{b.short}</span>
                    {selectedRole && (
                      <span className="text-[11px] text-accent">{selectedRole.weights[b.id]}%</span>
                    )}
                  </span>
                </SortTh>
              ))}
              <SortTh {...th} k="blendedPrice" className="text-right">
                $/1M
              </SortTh>
              <SortTh {...th} k="context" className="text-right">
                Context
              </SortTh>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className="border-b border-line last:border-0 hover:bg-track">
                <td className="px-2 py-2.5 text-center tabular-nums text-quiet">{m.rank}</td>
                {selectedRole && (
                  <td
                    className={`px-2 py-2.5 text-center text-xs tabular-nums ${
                      m.rankDelta > 0 ? "text-accent" : m.rankDelta < 0 ? "text-warn" : "text-quiet"
                    }`}
                  >
                    {m.rankDelta > 0 ? `▲${m.rankDelta}` : m.rankDelta < 0 ? `▼${Math.abs(m.rankDelta)}` : "·"}
                  </td>
                )}
                <td className="px-2 py-2.5">
                  <div className="whitespace-nowrap">{m.name}</div>
                  <div className="whitespace-nowrap text-[11px] text-quiet">
                    {m.provider} · <span className={m.open ? "text-accent" : ""}>{m.open ? "open weights" : "proprietary"}</span>
                  </div>
                </td>
                <td className="px-2 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold tabular-nums ${m.score === best.score ? "text-accent" : ""}`}>
                      {m.score.toFixed(1)}
                    </span>
                    <div className="h-1 w-12 rounded-full bg-track" aria-hidden>
                      <div className="h-1 rounded-full bg-ink" style={{ width: `${m.score}%` }} />
                    </div>
                  </div>
                </td>
                {visibleBenchmarks.map((b) => {
                  const v = m.scores[b.id];
                  const top = v === best[b.id];
                  return (
                    <td key={b.id} className={`px-2 py-2.5 tabular-nums ${top ? "font-semibold text-accent" : "text-muted"}`}>
                      {typeof v === "number" ? v.toFixed(1) : "-"}
                      {top && <span className="sr-only"> (best)</span>}
                    </td>
                  );
                })}
                <td className="px-2 py-2.5 text-right tabular-nums text-muted">{fmtPrice(m.blendedPrice)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-muted">{fmtCtx(m.context)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={(selectedRole ? 6 : 5) + visibleBenchmarks.length} className="px-3 py-10 text-center text-quiet">
                  No models match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-quiet">
        Teal marks the best score in each column. Price is USD per 1M tokens, blended 3:1 input to output.
      </p>
    </div>
  );
}
