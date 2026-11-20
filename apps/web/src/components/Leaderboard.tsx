"use client";

import { useMemo, useState } from "react";
import type { Benchmark, RankedModel } from "@/lib/data";

type SortKey = "rank" | "name" | "sodaScore" | "blendedPrice" | "context" | string;
type Sort = { key: SortKey; dir: 1 | -1 };
type Access = "all" | "open" | "closed";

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
    <th scope="col" className={`px-3 py-3 font-normal ${className}`} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button onClick={() => onToggle(k)} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-ink ${active ? "text-ink" : ""}`}>
        {children}
        <span className={`text-[10px] ${active ? "" : "opacity-30"}`}>{active && sort.dir === 1 ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}

const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

export default function Leaderboard({ models, benchmarks }: { models: RankedModel[]; benchmarks: Benchmark[] }) {
  const [query, setQuery] = useState("");
  const [access, setAccess] = useState<Access>("all");
  const [provider, setProvider] = useState("all");
  const [sort, setSort] = useState<Sort>({ key: "sodaScore", dir: -1 });

  const providers = useMemo(() => Array.from(new Set(models.map((m) => m.provider))).sort(), [models]);

  const best = useMemo(() => {
    const out: Record<string, number> = { sodaScore: Math.max(...models.map((m) => m.sodaScore)) };
    for (const b of benchmarks) out[b.id] = Math.max(...models.map((m) => m.scores[b.id] ?? 0));
    return out;
  }, [models, benchmarks]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const val = (m: RankedModel): string | number => {
      if (sort.key === "name") return m.name.toLowerCase();
      if (sort.key in m) return (m as unknown as Record<string, number>)[sort.key];
      return m.scores[sort.key] ?? -1;
    };
    return models
      .filter((m) => access === "all" || (access === "open") === m.open)
      .filter((m) => provider === "all" || m.provider === provider)
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q))
      .sort((a, b) => {
        const va = val(a);
        const vb = val(b);
        return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
      });
  }, [models, query, access, provider, sort]);

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: ASCENDING_FIRST.has(key) ? 1 : -1 }));
  const th = { sort, onToggle: toggle };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search models or providers"
          aria-label="Search models"
          className={`${control} w-full sm:w-72`}
        />
        <div className="inline-flex rounded-md bg-card p-1 text-sm shadow-border" role="group" aria-label="Filter by weights access">
          {(["all", "open", "closed"] as Access[]).map((a) => (
            <button
              key={a}
              onClick={() => setAccess(a)}
              aria-pressed={access === a}
              className={`rounded px-3 py-1 ${access === a ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
            >
              {a === "all" ? "All" : a === "open" ? "Open weights" : "Proprietary"}
            </button>
          ))}
        </div>
        <select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Filter by provider" className={control}>
          <option value="all">All providers</option>
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <span className="ml-auto text-sm text-quiet">
          {rows.length} of {models.length} models
        </span>
      </div>

      <div className="overflow-x-auto rounded-[10px] bg-card shadow-border">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-quiet">
            <tr>
              <SortTh {...th} k="rank" className="w-14 text-center">#</SortTh>
              <SortTh {...th} k="name">Model</SortTh>
              <SortTh {...th} k="sodaScore">Soda Score</SortTh>
              {benchmarks.map((b) => (
                <SortTh {...th} key={b.id} k={b.id}>
                  <span title={b.name}>{b.short}</span>
                </SortTh>
              ))}
              <SortTh {...th} k="blendedPrice" className="text-right">$/1M tok</SortTh>
              <SortTh {...th} k="context" className="text-right">Context</SortTh>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className="border-b border-line last:border-0 hover:bg-track">
                <td className="px-3 py-3 text-center text-quiet">{m.rank}</td>
                <td className="px-3 py-3">
                  <div>{m.name}</div>
                  <div className="text-xs text-quiet">
                    {m.provider} · <span className={m.open ? "text-accent" : ""}>{m.open ? "open weights" : "proprietary"}</span>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${m.sodaScore === best.sodaScore ? "text-accent" : ""}`}>{m.sodaScore.toFixed(1)}</span>
                    <div className="h-1 w-20 rounded-full bg-track" aria-hidden>
                      <div className="h-1 rounded-full bg-ink" style={{ width: `${m.sodaScore}%` }} />
                    </div>
                  </div>
                </td>
                {benchmarks.map((b) => {
                  const v = m.scores[b.id];
                  const top = v === best[b.id];
                  return (
                    <td key={b.id} className={`px-3 py-3 ${top ? "font-semibold text-accent" : "text-muted"}`}>
                      {typeof v === "number" ? v.toFixed(1) : "–"}
                      {top && <span className="sr-only"> (best)</span>}
                    </td>
                  );
                })}
                <td className="px-3 py-3 text-right text-muted">{fmtPrice(m.blendedPrice)}</td>
                <td className="px-3 py-3 text-right text-muted">{fmtCtx(m.context)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5 + benchmarks.length} className="px-3 py-10 text-center text-quiet">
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
