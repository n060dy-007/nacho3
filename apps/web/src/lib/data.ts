import raw from "../../../../data/leaderboard.json";

export type Benchmark = {
  id: string;
  directoryId?: string;
  name: string;
  short: string;
  category: string;
  description: string;
  metric: string;
  weight: number;
  source: string;
};

export type Model = {
  id: string;
  name: string;
  provider: string;
  open: boolean;
  released: string;
  context: number;
  price_in: number;
  price_out: number;
  scores: Record<string, number>;
};

export type RankedModel = Model & {
  rank: number;
  sodaScore: number;
  blendedPrice: number;
};

export type LeaderboardData = {
  sample: boolean;
  updated: string;
  benchmarks: Benchmark[];
  models: Model[];
};

export const data = raw as LeaderboardData;

/** Weighted mean across benchmarks (weights normalized over those present). */
export function sodaScore(m: Model, benchmarks: Benchmark[]): number {
  let sum = 0;
  let w = 0;
  for (const b of benchmarks) {
    const s = m.scores[b.id];
    if (typeof s === "number") {
      sum += s * b.weight;
      w += b.weight;
    }
  }
  return w ? sum / w : 0;
}

/** 3:1 input:output blended USD per 1M tokens. */
export const blendedPrice = (m: Model) => (3 * m.price_in + m.price_out) / 4;

export function rankModels(d: LeaderboardData = data): RankedModel[] {
  return d.models
    .map((m) => ({ ...m, sodaScore: sodaScore(m, d.benchmarks), blendedPrice: blendedPrice(m), rank: 0 }))
    .sort((a, b) => b.sodaScore - a.sodaScore)
    .map((m, i) => ({ ...m, rank: i + 1 }));
}
