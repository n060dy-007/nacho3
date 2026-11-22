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
  blendRoleId: string | null;
  blendPct: number;
  access: AccessFilter;
  maxPrice: number | null;
  minContext: number | null;
};

export type BenchmarkSwing = {
  benchmarkId: string;
  short: string;
  scoreA: number | null;
  scoreB: number | null;
  share: number;
  rawDiff: number | null;
  weightedSwing: number;
};

export type ModelComparison = {
  modelA: PersonalRankedModel;
  modelB: PersonalRankedModel;
  scoreDiff: number;
  priceDiff: number;
  contextDiff: number;
  swings: BenchmarkSwing[];
};

export type OccupationMatrixRow = {
  occupation: OccupationProfile;
  leader: PersonalRankedModel | null;
  runnerUp: PersonalRankedModel | null;
  margin: number;
  bestOpen: PersonalRankedModel | null;
  bestValue: PersonalRankedModel | null;
  topWeights: { benchmarkId: string; short: string; pct: number }[];
};

export type LocalResultsMeta = {
  updated?: string;
  suiteName?: string;
  runnerVersion?: string;
  recordCount?: number;
};

export type LocalResultsOverlay = {
  models: ScoreModel[];
  benchmarks: ScoreBenchmark[];
  meta: LocalResultsMeta;
};

export type LocalResultsParseResult =
  | { ok: true; data: LocalResultsOverlay }
  | { ok: false; error: string };

export const CUSTOM_ROLE_ID = "custom";

/** 3:1 input:output blended USD per 1M tokens. */
export function computeBlendedPrice(m: Pick<ScoreModel, "price_in" | "price_out">): number {
  return (3 * m.price_in + m.price_out) / 4;
}

/** Monthly spend in USD given blended $/1M token price and monthly token volume in millions. */
export function estimateMonthlyCost(blendedPricePerMillion: number, monthlyMillions: number): number {
  const price = Number.isFinite(blendedPricePerMillion) && blendedPricePerMillion > 0 ? blendedPricePerMillion : 0;
  const vol = Number.isFinite(monthlyMillions) && monthlyMillions > 0 ? monthlyMillions : 0;
  return price * vol;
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

/** Blend two occupation weight profiles, clamping secondaryPct to [0, 50]. */
export function blendOccupationWeights(
  primary: OccupationProfile,
  secondary: OccupationProfile,
  secondaryPct: number,
  benchmarks: ScoreBenchmark[],
): Record<string, number> {
  const clamped = Number.isFinite(secondaryPct) ? Math.max(0, Math.min(50, Math.round(secondaryPct))) : 0;
  if (clamped === 0 || primary.id === secondary.id) {
    return roleWeightsMap(primary, benchmarks);
  }
  const p = clamped / 100;
  const out: Record<string, number> = {};
  for (const b of benchmarks) {
    const w1 = primary.weights[b.id] ?? 0;
    const w2 = secondary.weights[b.id] ?? 0;
    out[b.id] = Math.max(0, Math.round((1 - p) * w1 + p * w2));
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

/** Head-to-head comparison broken down into per-benchmark weighted score swings. */
export function compareModelsForWeights(
  modelA: PersonalRankedModel,
  modelB: PersonalRankedModel,
  benchmarks: ScoreBenchmark[],
  weights: Record<string, number>,
): ModelComparison {
  const contribA = new Map(modelA.contributions.map((c) => [c.benchmarkId, c]));
  const contribB = new Map(modelB.contributions.map((c) => [c.benchmarkId, c]));
  const swings: BenchmarkSwing[] = [];

  for (const b of benchmarks) {
    const rawW = weights[b.id];
    if (typeof rawW !== "number" || !Number.isFinite(rawW) || rawW <= 0) continue;
    const cA = contribA.get(b.id);
    const cB = contribB.get(b.id);
    const scoreA = cA?.score ?? null;
    const scoreB = cB?.score ?? null;
    const share = cA && cA.share > 0 ? cA.share : cB ? cB.share : 0;
    const rawDiff = scoreA !== null && scoreB !== null ? scoreA - scoreB : null;
    const weightedSwing = (cA?.contribution ?? 0) - (cB?.contribution ?? 0);
    swings.push({
      benchmarkId: b.id,
      short: b.short,
      scoreA,
      scoreB,
      share,
      rawDiff,
      weightedSwing,
    });
  }

  swings.sort((a, b) => Math.abs(b.weightedSwing) - Math.abs(a.weightedSwing) || b.share - a.share);

  return {
    modelA,
    modelB,
    scoreDiff: modelA.personalScore - modelB.personalScore,
    priceDiff: modelA.blendedPrice - modelB.blendedPrice,
    contextDiff: modelA.context - modelB.context,
    swings,
  };
}

/** Build a compact summary matrix of leaders across all occupations. */
export function buildOccupationMatrix(
  models: ScoreModel[],
  benchmarks: ScoreBenchmark[],
  occupations: OccupationProfile[],
): OccupationMatrixRow[] {
  return occupations.map((occupation) => {
    const weights = roleWeightsMap(occupation, benchmarks);
    const ranked = scoreModelsForWeights(models, benchmarks, weights);
    const leader = ranked[0] ?? null;
    const runnerUp = ranked[1] ?? null;
    const margin = leader && runnerUp ? leader.personalScore - runnerUp.personalScore : 0;
    const bestOpen = ranked.find((m) => m.open) ?? null;
    const bestValue =
      ranked.length > 0
        ? [...ranked].sort((a, b) => {
            const va = a.blendedPrice > 0 ? a.personalScore / a.blendedPrice : a.personalScore;
            const vb = b.blendedPrice > 0 ? b.personalScore / b.blendedPrice : b.personalScore;
            return vb - va;
          })[0]
        : null;
    const norm = normalizeWeights(weights, benchmarks);
    const topWeights = benchmarks
      .filter((b) => norm[b.id] > 0)
      .sort((a, b) => norm[b.id] - norm[a.id])
      .slice(0, 3)
      .map((b) => ({
        benchmarkId: b.id,
        short: b.short,
        pct: Math.round(norm[b.id] * 100),
      }));

    return {
      occupation,
      leader,
      runnerUp,
      margin,
      bestOpen,
      bestValue,
      topWeights,
    };
  });
}

function weightsMatchMap(
  weights: Record<string, number>,
  baseline: Record<string, number>,
  benchmarks: ScoreBenchmark[],
): boolean {
  return benchmarks.every((b) => Math.round(weights[b.id] ?? 0) === Math.round(baseline[b.id] ?? 0));
}

export function encodeProfileParams(
  state: ProfileState,
  occupations: OccupationProfile[],
  benchmarks: ScoreBenchmark[],
): string {
  const params = new URLSearchParams();
  const role = occupations.find((o) => o.id === state.roleId);
  const blendRole =
    role && state.blendRoleId && state.blendRoleId !== role.id && state.blendPct > 0
      ? occupations.find((o) => o.id === state.blendRoleId)
      : undefined;
  const clampedBlend = blendRole ? Math.max(1, Math.min(50, Math.round(state.blendPct))) : 0;

  params.set("role", role ? role.id : CUSTOM_ROLE_ID);
  if (blendRole && clampedBlend > 0) {
    params.set("blend", `${blendRole.id}:${clampedBlend}`);
  }

  const expectedBaseline = role
    ? blendRole && clampedBlend > 0
      ? blendOccupationWeights(role, blendRole, clampedBlend, benchmarks)
      : roleWeightsMap(role, benchmarks)
    : null;

  if (!expectedBaseline || !weightsMatchMap(state.weights, expectedBaseline, benchmarks)) {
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

  let roleId = matchedRole ? matchedRole.id : CUSTOM_ROLE_ID;
  let blendRoleId: string | null = null;
  let blendPct = 0;

  const rawBlend = params.get("blend");
  if (matchedRole && rawBlend) {
    const colon = rawBlend.indexOf(":");
    if (colon > 0) {
      const targetId = rawBlend.slice(0, colon).trim();
      const pctNum = Number(rawBlend.slice(colon + 1).trim());
      const matchedBlend = occupations.find((o) => o.id === targetId && o.id !== matchedRole.id);
      if (matchedBlend && Number.isFinite(pctNum) && pctNum >= 1) {
        blendRoleId = matchedBlend.id;
        blendPct = Math.max(1, Math.min(50, Math.round(pctNum)));
      }
    }
  }

  const blendRoleObj = blendRoleId ? occupations.find((o) => o.id === blendRoleId) : undefined;
  let weights = matchedRole
    ? blendRoleObj && blendPct > 0
      ? blendOccupationWeights(matchedRole, blendRoleObj, blendPct, benchmarks)
      : roleWeightsMap(matchedRole, benchmarks)
    : defaultWeightsMap(benchmarks);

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

  return { roleId, weights, blendRoleId, blendPct, access, maxPrice, minContext };
}

export function parseLocalResultsJson(
  rawText: string,
  baseBenchmarks: ScoreBenchmark[],
): LocalResultsParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Expected a JSON object with a models array." };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.models) || obj.models.length === 0) {
    return { ok: false, error: "JSON must contain a non-empty models array." };
  }

  const models: ScoreModel[] = [];
  let totalScoreCount = 0;

  for (let i = 0; i < obj.models.length; i++) {
    const rawM = obj.models[i];
    if (!rawM || typeof rawM !== "object" || Array.isArray(rawM)) {
      return { ok: false, error: `Model entry #${i + 1} is not an object.` };
    }
    const m = rawM as Record<string, unknown>;
    if (typeof m.id !== "string" || !m.id.trim()) {
      return { ok: false, error: `Model entry #${i + 1} is missing a string id.` };
    }
    if (!m.scores || typeof m.scores !== "object" || Array.isArray(m.scores)) {
      return { ok: false, error: `Model "${m.id}" is missing a scores object.` };
    }
    const cleanScores: Record<string, number> = {};
    for (const [k, v] of Object.entries(m.scores as Record<string, unknown>)) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        return { ok: false, error: `Model "${m.id}" has a non-numeric score for "${k}".` };
      }
      cleanScores[k] = v;
      totalScoreCount++;
    }

    models.push({
      id: m.id.trim(),
      name: typeof m.name === "string" && m.name.trim() ? m.name.trim() : m.id.trim(),
      provider: typeof m.provider === "string" && m.provider.trim() ? m.provider.trim() : "Local",
      open: typeof m.open === "boolean" ? m.open : false,
      released: typeof m.released === "string" && m.released.trim() ? m.released.trim() : "local",
      context: typeof m.context === "number" && Number.isFinite(m.context) && m.context > 0 ? m.context : 128000,
      price_in: typeof m.price_in === "number" && Number.isFinite(m.price_in) && m.price_in >= 0 ? m.price_in : 0,
      price_out: typeof m.price_out === "number" && Number.isFinite(m.price_out) && m.price_out >= 0 ? m.price_out : 0,
      scores: cleanScores,
    });
  }

  if (totalScoreCount === 0) {
    return { ok: false, error: "Models array contains zero numeric benchmark scores." };
  }

  const benchMap = new Map<string, ScoreBenchmark>();
  const benchOrder: string[] = [];
  for (const b of baseBenchmarks) {
    benchMap.set(b.id, { ...b });
    benchOrder.push(b.id);
  }

  if (Array.isArray(obj.benchmarks)) {
    for (const rawB of obj.benchmarks) {
      if (!rawB || typeof rawB !== "object" || Array.isArray(rawB)) continue;
      const b = rawB as Record<string, unknown>;
      if (typeof b.id !== "string" || !b.id.trim()) continue;
      const id = b.id.trim();
      const existing = benchMap.get(id);
      const merged: ScoreBenchmark = {
        id,
        directoryId: typeof b.directoryId === "string" ? b.directoryId : existing?.directoryId,
        name: typeof b.name === "string" && b.name.trim() ? b.name.trim() : (existing?.name ?? id),
        short: typeof b.short === "string" && b.short.trim() ? b.short.trim() : (existing?.short ?? id.slice(0, 14)),
        category: typeof b.category === "string" && b.category.trim() ? b.category.trim() : (existing?.category ?? "Custom"),
        weight:
          typeof b.weight === "number" && Number.isFinite(b.weight) && b.weight >= 0
            ? b.weight
            : (existing?.weight ?? 0),
      };
      if (!existing) benchOrder.push(id);
      benchMap.set(id, merged);
    }
  }

  for (const m of models) {
    for (const key of Object.keys(m.scores)) {
      if (!benchMap.has(key)) {
        benchOrder.push(key);
        benchMap.set(key, {
          id: key,
          name: key,
          short: key.slice(0, 14),
          category: "Custom",
          weight: 0,
        });
      }
    }
  }

  const rawMeta = obj.meta && typeof obj.meta === "object" && !Array.isArray(obj.meta)
    ? (obj.meta as Record<string, unknown>)
    : {};

  const meta: LocalResultsMeta = {
    updated: typeof obj.updated === "string" ? obj.updated : undefined,
    suiteName: typeof rawMeta.suiteName === "string" ? rawMeta.suiteName : undefined,
    runnerVersion: typeof rawMeta.runnerVersion === "string" ? rawMeta.runnerVersion : undefined,
    recordCount: typeof rawMeta.recordCount === "number" && Number.isFinite(rawMeta.recordCount)
      ? rawMeta.recordCount
      : undefined,
  };

  return {
    ok: true,
    data: {
      models,
      benchmarks: benchOrder.map((id) => benchMap.get(id)!),
      meta,
    },
  };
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
        scoreKey: b.id,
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
