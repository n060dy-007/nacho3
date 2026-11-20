"use client";

import { useMemo, useState } from "react";
import type { Benchmark, RankedModel } from "@/lib/data";

type SortKey = "rank" | "name" | "sodaScore" | "blendedPrice" | "context" | string;
type Access = "all" | "open" | "closed";

const fmtCtx = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${Math.round(n / 1000)}K`);
const fmtPrice = (n: number) => `$${n.toFixed(2)}`;

function scoreColor(v: number) {
  if (v >= 85) return "bg-soda-600";
  if (v >= 75) return "bg-soda-500";
  if (v >= 65) return "bg-sky-400";
  return "bg-slate-300";
}

function SortTh({
  k,
  sort,
  onToggle,
  children,
  className = "",
}: {
  k: SortKey;
  sort: { key: SortKey; dir: 1 | -1 };
  onToggle: (k: SortKey) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const active = sort.key === k;
  return (
    <th scope="col" className={`px-3 py-3 font-medium ${className}`} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button onClick={() => onToggle(k)} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-soda-700">
        {children}
        <span className={`text-[10px] ${active ? "opacity-100" : "opacity-25"}`}>{active && sort.dir === 1 ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}

export default function Leaderboard({
  models,
  benchmarks,
}: {
  models: RankedModel[];
  benchmarks: Benchmark[];
}) {
  const [query, setQuery] = useState("");
  const [access, setAccess] = useState<Access>("all");
  const [provider, setProvider] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "sodaScore", dir: -1 });

  const providers = useMemo(() => Array.from(new Set(models.map((m) => m.provider))).sort(), [models]);

  const best = useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of benchmarks) out[b.id] = Math.max(...models.map((m) => m.scores[b.id] ?? 0));
    out.sodaScore = Math.max(...models.map((m) => m.sodaScore));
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
      .filter((m) => (access === "all" ? true : access === "open" ? m.open : !m.open))
      .filter((m) => provider === "all" || m.provider === provider)
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q))
      .sort((a, b) => {
        const va = val(a);
        const vb = val(b);
        return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
      });
  }, [models, query, access, provider, sort]);

  const toggle = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "name" || key === "rank" || key === "blendedPrice" ? 1 : -1 },
    );

  const th = { sort, onToggle: toggle };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search models or providers…"
          aria-label="Search models"
          className="h-10 w-full sm:w-72 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-soda-500 focus:ring-2 focus:ring-soda-100"
        />
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-sm" role="group" aria-label="Filter by weights access">
          {(["all", "open", "closed"] as Access[]).map((a) => (
            <button
              key={a}
              onClick={() => setAccess(a)}
              aria-pressed={access === a}
              className={`rounded-md px-3 py-1.5 capitalize ${access === a ? "bg-soda-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              {a === "all" ? "All" : a === "open" ? "Open weights" : "Proprietary"}
            </button>
          ))}
        </div>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          aria-label="Filter by provider"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-soda-500"
        >
          <option value="all">All providers</option>
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <span className="ml-auto text-sm text-slate-500">
          {rows.length} of {models.length} models
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500 border-b border-slate-200">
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
              <tr key={m.id} className="border-b border-slate-100 last:border-0 hover:bg-soda-50/60">
                <td className="px-3 py-3 text-center font-mono text-slate-500">
                  {m.rank <= 3 ? (
                    <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${m.rank === 1 ? "bg-fizz text-slate-900" : m.rank === 2 ? "bg-slate-200 text-slate-700" : "bg-orange-200 text-orange-900"}`}>
                      {m.rank}
                    </span>
                  ) : (
                    m.rank
                  )}
                </td>
                <td className="px-3 py-3">
                  <div className="font-medium text-slate-900">{m.name}</div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    {m.provider}
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${m.open ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {m.open ? "open" : "proprietary"}
                    </span>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`font-mono font-semibold ${m.sodaScore === best.sodaScore ? "text-soda-700" : "text-slate-900"}`}>
                      {m.sodaScore.toFixed(1)}
                    </span>
                    <div className="h-1.5 w-20 rounded-full bg-slate-100" aria-hidden>
                      <div className="h-1.5 rounded-full bg-gradient-to-r from-soda-500 to-soda-700" style={{ width: `${m.sodaScore}%` }} />
                    </div>
                  </div>
                </td>
                {benchmarks.map((b) => {
                  const v = m.scores[b.id];
                  return (
                    <td key={b.id} className="px-3 py-3">
                      {typeof v === "number" ? (
                        <div className="flex flex-col gap-1">
                          <span className={`font-mono ${v === best[b.id] ? "font-semibold text-soda-700" : "text-slate-700"}`}>
                            {v.toFixed(1)}
                            {v === best[b.id] && <span className="ml-1 text-[10px] text-fizz" aria-label="best">★</span>}
                          </span>
                          <div className="h-1 w-14 rounded-full bg-slate-100" aria-hidden>
                            <div className={`h-1 rounded-full ${scoreColor(v)}`} style={{ width: `${v}%` }} />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-3 py-3 text-right font-mono text-slate-700">{fmtPrice(m.blendedPrice)}</td>
                <td className="px-3 py-3 text-right font-mono text-slate-700">{fmtCtx(m.context)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5 + benchmarks.length} className="px-3 py-10 text-center text-slate-500">
                  No models match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Click a column header to sort. ★ = best on that benchmark. Price is blended 3:1 input:output USD per 1M tokens.
      </p>
    </div>
  );
}
