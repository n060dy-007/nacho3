export type ScoreBenchmark = {
  id: string;
  directoryId?: string;
  name: string;
  short: string;
  category: string;
  weight: number;
};

export type ScoreModel = {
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

export type OccupationProfile = {
  id: string;
  title: string;
  soc: string;
  family: string;
  summary: string;
  digitalShare: "High" | "Medium";
  tasks: string[];
  weights: Record<string, number>;
  recommendedBenchmarks: string[];
  minContext: number;
  blindSpots: string;
};

export type BenchmarkContribution = {
  benchmarkId: string;
  short: string;
  score: number | null;
  rawWeight: number;
  share: number;
  contribution: number;
};

export type PersonalRankedModel = ScoreModel & {
  generalRank: number;
  generalScore: number;
  personalRank: number;
  personalScore: number;
  rankDelta: number;
  scoreDelta: number;
  blendedPrice: number;
  coverage: { scored: number; active: number };
  contributions: BenchmarkContribution[];
};

export type AccessFilter = "all" | "open" | "closed";

export type ProfileState = {
  roleId: string;
  weights: Record<string, number>;
  access: AccessFilter;
  maxPrice: number | null;
  minContext: number | null;
};

export const CUSTOM_ROLE_ID = "custom";

/** 3:1 input:output blended USD per 1M tokens. */
export function computeBlendedPrice(m: Pick<ScoreModel, "price_in" | "price_out">): number {
  return (3 * m.price_in + m.price_out) / 4;
}

/** Clamp negative or non-finite weights to 0 and normalize active weights to sum to 1. */
export function normalizeWeights(
  weights: Record<string, number>,
  benchmarks: ScoreBenchmark[],
): Record<string, number> {
  const clean: Record<string, number> = {};
  let sum = 0;
  for (const b of benchmarks) {
    const raw = weights[b.id];
    const v = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
    clean[b.id] = v;
    sum += v;
  }
  const out: Record<string, number> = {};
  for (const b of benchmarks) {
    out[b.id] = sum > 0 ? clean[b.id] / sum : 0;
  }
  return out;
}

export function defaultWeightsMap(benchmarks: ScoreBenchmark[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of benchmarks) {
    out[b.id] = Math.round(b.weight * 100);
  }
  return out;
}

export function roleWeightsMap(
  role: OccupationProfile | undefined,
  benchmarks: ScoreBenchmark[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of benchmarks) {
    const v = role?.weights[b.id];
    out[b.id] = typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
  }
  return out;
}

function compareScoredModels(
  aScore: number,
  aPrice: number,
  aName: string,
  bScore: number,
  bPrice: number,
  bName: string,
): number {
  if (Math.abs(bScore - aScore) > 1e-9) return bScore - aScore;
  if (Math.abs(aPrice - bPrice) > 1e-9) return aPrice - bPrice;
  return aName.localeCompare(bName);
}

function weightedMeanForModel(
  model: ScoreModel,
  benchmarks: ScoreBenchmark[],
  weights: Record<string, number>,
): { score: number; scored: number; active: number; contributions: BenchmarkContribution[] } {
  let active = 0;
  let scored = 0;
  let activePresentWeight = 0;

  for (const b of benchmarks) {
    const w = weights[b.id];
    if (typeof w === "number" && Number.isFinite(w) && w > 0) {
      active++;
      if (typeof model.scores[b.id] === "number" && Number.isFinite(model.scores[b.id])) {
        scored++;
        activePresentWeight += w;
      }
    }
  }

  let totalScore = 0;
  const contributions: BenchmarkContribution[] = [];

  for (const b of benchmarks) {
    const raw = weights[b.id];
    const rawWeight = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
    if (rawWeight <= 0) continue;
    const rawVal = model.scores[b.id];
    const hasScore = typeof rawVal === "number" && Number.isFinite(rawVal);
    const share = hasScore && activePresentWeight > 0 ? rawWeight / activePresentWeight : 0;
    const contribution = hasScore ? rawVal * share : 0;
    totalScore += contribution;
    contributions.push({
      benchmarkId: b.id,
      short: b.short,
      score: hasScore ? rawVal : null,
      rawWeight,
      share,
      contribution,
    });
  }

  contributions.sort((a, b) => b.share - a.share || b.rawWeight - a.rawWeight);

  return {
    score: activePresentWeight > 0 ? totalScore : 0,
    scored,
    active,
    contributions,
  };
}

/** Rank models against custom/occupation weights and compute rank/score deltas vs default Soda Score. */
export function scoreModelsForWeights(
  models: ScoreModel[],
  benchmarks: ScoreBenchmark[],
  weights: Record<string, number>,
): PersonalRankedModel[] {
  const defaultWeights: Record<string, number> = {};
  for (const b of benchmarks) {
    defaultWeights[b.id] = b.weight;
  }

  const generalSorted = models
    .map((m) => ({
      id: m.id,
      name: m.name,
      blendedPrice: computeBlendedPrice(m),
      generalScore: weightedMeanForModel(m, benchmarks, defaultWeights).score,
    }))
    .sort((a, b) =>
      compareScoredModels(a.generalScore, a.blendedPrice, a.name, b.generalScore, b.blendedPrice, b.name),
    );

  const generalMap = new Map<string, { rank: number; score: number }>();
  generalSorted.forEach((item, index) => {
    generalMap.set(item.id, { rank: index + 1, score: item.generalScore });
  });

  const personal = models.map((m) => {
    const blendedPrice = computeBlendedPrice(m);
    const gen = generalMap.get(m.id) ?? { rank: 0, score: 0 };
    const calc = weightedMeanForModel(m, benchmarks, weights);
    return {
      ...m,
      blendedPrice,
      generalRank: gen.rank,
      generalScore: gen.score,
      personalRank: 0,
      personalScore: calc.score,
      rankDelta: 0,
      scoreDelta: calc.score - gen.score,
      coverage: { scored: calc.scored, active: calc.active },
      contributions: calc.contributions,
    };
  });

  personal.sort((a, b) =>
    compareScoredModels(a.personalScore, a.blendedPrice, a.name, b.personalScore, b.blendedPrice, b.name),
  );

  return personal.map((m, idx) => {
    const personalRank = idx + 1;
    return {
      ...m,
      personalRank,
      rankDelta: m.generalRank - personalRank,
    };
  });
}

export function filterPersonalModels(
  ranked: PersonalRankedModel[],
  filters: { access: AccessFilter; maxPrice: number | null; minContext: number | null },
): PersonalRankedModel[] {
  return ranked.filter((m) => {
    if (filters.access !== "all" && (filters.access === "open") !== m.open) return false;
    if (filters.maxPrice !== null && m.blendedPrice > filters.maxPrice) return false;
    if (filters.minContext !== null && m.context < filters.minContext) return false;
    return true;
  });
}

function weightsMatchRole(
  weights: Record<string, number>,
  role: OccupationProfile | undefined,
  benchmarks: ScoreBenchmark[],
): boolean {
  if (!role) return false;
  const defaults = roleWeightsMap(role, benchmarks);
  return benchmarks.every((b) => Math.round(weights[b.id] ?? 0) === Math.round(defaults[b.id] ?? 0));
}

export function encodeProfileParams(
  state: ProfileState,
  occupations: OccupationProfile[],
  benchmarks: ScoreBenchmark[],
): string {
  const params = new URLSearchParams();
  const role = occupations.find((o) => o.id === state.roleId);
  params.set("role", role ? role.id : CUSTOM_ROLE_ID);

  if (!role || !weightsMatchRole(state.weights, role, benchmarks)) {
    const pairs = benchmarks
      .map((b) => [b.id, Math.max(0, Math.min(100, Math.round(state.weights[b.id] ?? 0)))] as const)
      .filter(([, v]) => v > 0)
      .map(([id, v]) => `${id}:${v}`);
    if (pairs.length > 0) params.set("w", pairs.join(","));
  }

  if (state.access === "open") params.set("open", "1");
  if (state.access === "closed") params.set("open", "0");
  if (state.maxPrice !== null && Number.isFinite(state.maxPrice)) params.set("maxPrice", String(state.maxPrice));
  if (state.minContext !== null && Number.isFinite(state.minContext)) params.set("minCtx", String(state.minContext));

  return `?${params.toString()}`;
}

export function decodeProfileParams(
  search: string,
  occupations: OccupationProfile[],
  benchmarks: ScoreBenchmark[],
  defaultRoleId = "software-developer",
): ProfileState {
  const query = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(query);
  const requestedRole = params.get("role");

  const validBenchmarks = new Set(benchmarks.map((b) => b.id));
  const fallbackRole = occupations.find((o) => o.id === defaultRoleId) ?? occupations[0];
  const matchedRole =
    requestedRole === CUSTOM_ROLE_ID ? undefined : (occupations.find((o) => o.id === requestedRole) ?? fallbackRole);

  let weights = matchedRole ? roleWeightsMap(matchedRole, benchmarks) : defaultWeightsMap(benchmarks);
  let roleId = matchedRole ? matchedRole.id : CUSTOM_ROLE_ID;

  const rawWeights = params.get("w");
  if (rawWeights) {
    const parsed: Record<string, number> = {};
    for (const b of benchmarks) parsed[b.id] = 0;
    let sawAny = false;
    for (const entry of rawWeights.split(",")) {
      const idx = entry.indexOf(":");
      if (idx <= 0) continue;
      const id = entry.slice(0, idx).trim();
      const num = Number(entry.slice(idx + 1).trim());
      if (validBenchmarks.has(id) && Number.isFinite(num)) {
        parsed[id] = Math.max(0, Math.min(100, Math.round(num)));
        sawAny = true;
      }
    }
    if (sawAny) {
      weights = parsed;
      if (!matchedRole) roleId = CUSTOM_ROLE_ID;
    }
  }

  const openParam = params.get("open");
  const access: AccessFilter = openParam === "1" ? "open" : openParam === "0" ? "closed" : "all";

  const maxPriceRaw = params.get("maxPrice");
  const maxPriceNum = maxPriceRaw !== null ? Number(maxPriceRaw) : NaN;
  const maxPrice = maxPriceRaw !== null && Number.isFinite(maxPriceNum) && maxPriceNum > 0 ? maxPriceNum : null;

  const minCtxRaw = params.get("minCtx");
  const minCtxNum = minCtxRaw !== null ? Number(minCtxRaw) : NaN;
  const minContext = minCtxRaw !== null && Number.isFinite(minCtxNum) && minCtxNum > 0 ? minCtxNum : null;

  return { roleId, weights, access, maxPrice, minContext };
}

export type SuiteDirectoryEntry = {
  name: string;
  metric: string;
  harness?: string;
  url: string;
};

export function buildOccupationSuiteJson(
  roleTitle: string,
  soc: string | null,
  weights: Record<string, number>,
  benchmarks: ScoreBenchmark[],
  directoryById: Map<string, SuiteDirectoryEntry>,
): string {
  const shares = normalizeWeights(weights, benchmarks);
  const items = benchmarks
    .filter((b) => shares[b.id] > 0)
    .map((b) => {
      const dir = b.directoryId ? directoryById.get(b.directoryId) : undefined;
      return {
        id: b.directoryId ?? b.id,
        name: dir?.name ?? b.name,
        metric: dir?.metric ?? "score",
        weight: Number(shares[b.id].toFixed(4)),
        harness: dir?.harness ?? null,
        url: dir?.url ?? "https://nacho3.org/benchmarks",
      };
    });

  const payload = {
    name: "personal-baking-soda-suite",
    occupation: roleTitle,
    soc,
    created: new Date().toISOString().slice(0, 10),
    benchmarks: items,
  };
  return JSON.stringify(payload, null, 2);
}
