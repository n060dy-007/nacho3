import raw from "../../../../data/occupations.json";
import type { OccupationProfile } from "./scoring";

export type OccupationsData = {
  updated: string;
  taxonomy: string;
  occupations: OccupationProfile[];
};

export const occupationsData = raw as unknown as OccupationsData;
export const occupations = occupationsData.occupations;

/** Ordered list of O*NET job families with occupation counts. */
export function getOccupationFamilies(list: OccupationProfile[] = occupations): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const o of list) {
    counts.set(o.family, (counts.get(o.family) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count }));
}
