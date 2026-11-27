import raw from "../../../../data/occupations.json";
import type { OccupationProfile } from "./scoring";

export type OccupationsData = {
  updated: string;
  taxonomy: string;
  occupations: OccupationProfile[];
};

function normalizeWeights(weights: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(weights)) {
    if (typeof val === "number" && Number.isFinite(val)) {
      out[key] = val;
    }
  }
  return out;
}

const parsedOccupations: OccupationProfile[] = raw.occupations.map((item) => ({
  id: item.id,
  title: item.title,
  soc: item.soc,
  family: item.family,
  summary: item.summary,
  digitalShare: item.digitalShare === "Medium" ? "Medium" : "High",
  tasks: [...item.tasks],
  weights: normalizeWeights(item.weights),
  recommendedBenchmarks: [...item.recommendedBenchmarks],
  minContext: item.minContext,
  blindSpots: item.blindSpots,
}));

export const occupationsData: OccupationsData = {
  updated: raw.updated,
  taxonomy: raw.taxonomy,
  occupations: parsedOccupations,
};

export const occupations = occupationsData.occupations;

/** Ordered list of O*NET job families with occupation counts. */
export function getOccupationFamilies(list: OccupationProfile[] = occupations): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const o of list) {
    counts.set(o.family, (counts.get(o.family) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count }));
}
