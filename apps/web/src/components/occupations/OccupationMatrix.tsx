"use client";

import type { OccupationMatrixRow, OccupationProfile } from "@/lib/scoring";
import { fmtPrice } from "./formatters";

type Props = {
  occupationsCount: number;
  families: { name: string; count: number }[];
  matrixFamily: string;
  onSelectFamily: (family: string) => void;
  rows: OccupationMatrixRow[];
  selectedRoleId: string;
  onSelectRole: (role: OccupationProfile) => void;
};

export default function OccupationMatrix({
  occupationsCount,
  families,
  matrixFamily,
  onSelectFamily,
  rows,
  selectedRoleId,
  onSelectRole,
}: Props) {
  return (
    <section id="matrix" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">5. Top models across all 21 occupations</h2>
          <p className="text-sm text-muted">
            Overview of #1 overall, margin over #2, best open-weights model, and top value model per O*NET role.
          </p>
        </div>
        <span className="text-xs text-quiet">{rows.length} roles shown</span>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter occupation matrix by family">
        <button
          type="button"
          onClick={() => onSelectFamily("all")}
          aria-pressed={matrixFamily === "all"}
          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs shadow-border ${
            matrixFamily === "all" ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
          }`}
        >
          All ({occupationsCount})
        </button>
        {families.map((f) => (
          <button
            type="button"
            key={f.name}
            onClick={() => onSelectFamily(f.name)}
            aria-pressed={matrixFamily === f.name}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs shadow-border ${
              matrixFamily === f.name ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
            }`}
          >
            {f.name} ({f.count})
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-[10px] bg-card shadow-border">
        <table className="w-full text-[13px]">
          <thead className="border-b border-line text-left text-quiet">
            <tr>
              <th scope="col" className="px-2 py-2.5 font-normal">
                Occupation
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                O*NET
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                Top weights
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                #1 Overall
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-normal">
                Margin
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                #1 Open
              </th>
              <th scope="col" className="px-2 py-2.5 font-normal">
                #1 Value
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isSelected = selectedRoleId === row.occupation.id;
              return (
                <tr
                  key={row.occupation.id}
                  className={`border-b border-line last:border-0 hover:bg-track ${isSelected ? "bg-track/60" : ""}`}
                >
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => onSelectRole(row.occupation)}
                      className={`cursor-pointer text-left font-medium hover:underline ${
                        isSelected ? "text-accent" : "text-ink"
                      }`}
                    >
                      {row.occupation.title}
                    </button>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-xs tabular-nums text-quiet">{row.occupation.soc}</td>
                  <td className="px-2 py-2 text-xs text-muted">
                    {row.topWeights.map((w) => `${w.short} ${w.pct}%`).join(", ")}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {row.leader ? (
                      <>
                        <span className="font-medium text-ink">{row.leader.name}</span>{" "}
                        <span className="text-xs tabular-nums text-accent">{row.leader.personalScore.toFixed(1)}</span>
                      </>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-2 py-2 text-right text-xs tabular-nums text-quiet">+{row.margin.toFixed(1)}</td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {row.bestOpen ? (
                      <>
                        <span className="text-ink">{row.bestOpen.name}</span>{" "}
                        <span className="text-xs tabular-nums text-muted">{row.bestOpen.personalScore.toFixed(1)}</span>
                      </>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {row.bestValue ? (
                      <>
                        <span className="text-ink">{row.bestValue.name}</span>{" "}
                        <span className="text-xs tabular-nums text-muted">{fmtPrice(row.bestValue.blendedPrice)}</span>
                      </>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
