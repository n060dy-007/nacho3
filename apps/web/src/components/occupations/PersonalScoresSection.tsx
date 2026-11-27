"use client";

import { Fragment } from "react";
import type {
  AccessFilter,
  OccupationProfile,
  PersonalRankedModel,
  ProfileState,
  ScoreBenchmark,
} from "@/lib/scoring";
import { control, fmtCtx, fmtPrice, type Sort, type SortKey } from "./formatters";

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

type Props = {
  activeHeading: string;
  hasQaPriority: boolean;
  selectedRole: OccupationProfile | undefined;
  activeModelsCount: number;
  filteredModels: PersonalRankedModel[];
  sortedModels: PersonalRankedModel[];
  activeCatalog: ScoreBenchmark[];
  activeBenchmarks: ScoreBenchmark[];
  shares: Record<string, number>;
  bestInCols: Record<string, number>;
  topPick: PersonalRankedModel | undefined;
  bestOpen: PersonalRankedModel | undefined;
  bestValue: PersonalRankedModel | undefined;
  profile: ProfileState;
  showAllCols: boolean;
  expandedId: string | null;
  sort: Sort;
  onToggleSort: (k: SortKey) => void;
  onToggleExpand: (id: string | null) => void;
  onToggleShowAllCols: () => void;
  onUpdateAccess: (access: AccessFilter) => void;
  onUpdateMaxPrice: (maxPrice: number | null) => void;
  onUpdateMinContext: (minContext: number | null) => void;
};

export default function PersonalScoresSection({
  activeHeading,
  hasQaPriority,
  selectedRole,
  activeModelsCount,
  filteredModels,
  sortedModels,
  activeCatalog,
  activeBenchmarks,
  shares,
  bestInCols,
  topPick,
  bestOpen,
  bestValue,
  profile,
  showAllCols,
  expandedId,
  sort,
  onToggleSort,
  onToggleExpand,
  onToggleShowAllCols,
  onUpdateAccess,
  onUpdateMaxPrice,
  onUpdateMinContext,
}: Props) {
  const th = { sort, onToggle: onToggleSort };
  const formatDelta = (d: number) => (d > 0 ? `+${d} vs general` : d < 0 ? `${d} vs general` : "Same as general rank");

  return (
    <section id="scores" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">3. Personal model scores</h2>
          <p className="text-sm text-muted">
            Ranked for <strong className="text-ink">{activeHeading}</strong>. Δ compares personal rank against the
            general Soda Score leaderboard.
            {hasQaPriority && <span className="ml-2 font-medium text-accent">Priority from Profile Q&amp;A active.</span>}
          </p>
        </div>
        <p className="text-xs text-quiet">
          {filteredModels.length} of {activeModelsCount} models shown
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
              onClick={() => onUpdateAccess(a)}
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
          onChange={(e) => onUpdateMaxPrice(e.target.value === "any" ? null : Number(e.target.value))}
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
          onChange={(e) => onUpdateMinContext(e.target.value === "any" ? null : Number(e.target.value))}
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
            onClick={() => onUpdateMinContext(selectedRole.minContext)}
            className="h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-accent shadow-border hover:shadow-border-hover"
          >
            Role suggests {fmtCtx(selectedRole.minContext)}+ ctx (apply)
          </button>
        )}

        <button
          type="button"
          onClick={onToggleShowAllCols}
          className="ml-auto h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-muted shadow-border hover:text-ink"
        >
          {showAllCols
            ? `Active tests (${activeCatalog.filter((b) => shares[b.id] > 0).length || 5})`
            : `All ${activeCatalog.length} tests`}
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
                          onClick={() => onToggleExpand(isExpanded ? null : m.id)}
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
                              <div
                                key={c.benchmarkId}
                                className="flex items-center justify-between rounded bg-card px-2.5 py-1.5 shadow-border"
                              >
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
  );
}
