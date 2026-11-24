import type { AccessFilter, OccupationProfile, ScoreBenchmark } from "./scoring.ts";

export type ProfileQuestionId = "role" | "failure" | "inputs" | "privacy" | "budget";

export type ProfileQuestion = {
  id: ProfileQuestionId;
  shortLabel: string;
  prompt: string;
  hint: string;
  placeholder: string;
};

export type TranscriptSource = "voice" | "typed" | "upload" | "sample";

export type TranscriptEntry = {
  questionId: ProfileQuestionId | "freeform";
  prompt: string;
  answer: string;
  source: TranscriptSource;
  updatedAt: string;
};

export type PriorityTier = "P1" | "P2" | "P3";

export type CostPriority = "accuracy-first" | "balanced" | "budget-first";

export type PriorityItem = {
  rank: number;
  benchmarkId: string;
  directoryId?: string;
  short: string;
  name: string;
  category: string;
  weight: number;
  sharePct: number;
  tier: PriorityTier;
  evidence: string[];
};

export type DirectoryBenchmarkLite = {
  id: string;
  name: string;
  domain: string;
  status: string;
  measures: string;
  aiRunnable?: boolean;
};

export type UserProfilePriority = {
  hasSignals: boolean;
  primaryRoleId: string;
  primaryRoleTitle: string;
  blendRoleId: string | null;
  blendRoleTitle: string | null;
  blendPct: number;
  weights: Record<string, number>;
  priorities: PriorityItem[];
  constraints: {
    access: AccessFilter;
    accessReason: string | null;
    maxPrice: number | null;
    priceReason: string | null;
    minContext: number | null;
    contextReason: string | null;
    costPriority: CostPriority;
    monthlyMillionsHint: number;
  };
  summary: string;
  matchedQuotes: string[];
};

export type StoredPrioritySession = {
  version: 1;
  updatedAt: string;
  answers: Record<ProfileQuestionId, string>;
  freeformTranscript: string;
  sources: Partial<Record<ProfileQuestionId | "freeform", TranscriptSource>>;
  priority: UserProfilePriority;
};

export type DirectoryPriorityMatch = {
  tier: PriorityTier | null;
  score: number;
  reason: string | null;
};

export const EMPTY_ANSWERS: Record<ProfileQuestionId, string> = {
  role: "",
  failure: "",
  inputs: "",
  privacy: "",
  budget: "",
};

export const PROFILE_QUESTIONS: readonly ProfileQuestion[] = [
  {
    id: "role",
    shortLabel: "Q1 Role",
    prompt: "What is your job, and which tasks do you want AI to handle most days?",
    hint: "Mention your title, field, and everyday deliverables.",
    placeholder: "Example: I am a corporate lawyer reviewing contracts and drafting legal memos.",
  },
  {
    id: "failure",
    shortLabel: "Q2 Mistakes",
    prompt: "Which AI mistake hurts your work the most if a model gets it wrong?",
    hint: "Say if invented facts, wrong math, missed format rules, broken code, or unsafe clinical advice hurts most.",
    placeholder: "Example: Invented case citations, missed clauses on page 80, or misstated terms.",
  },
  {
    id: "inputs",
    shortLabel: "Q3 Context",
    prompt: "How long are your typical inputs, and must the model call tools or APIs?",
    hint: "Mention long PDFs, entire repositories, 10-K filings, CRM tools, shell scripts, or 200K+ tokens.",
    placeholder: "Example: 150-page contracts and discovery packets around 200K tokens per session.",
  },
  {
    id: "privacy",
    shortLabel: "Q4 Privacy",
    prompt: "Do you require open-weights or self-hosted models, or are hosted APIs fine?",
    hint: "Mention HIPAA, air-gapped networks, self-hosting, or if proprietary cloud models are allowed.",
    placeholder: "Example: Hosted proprietary APIs are fine under enterprise zero-retention terms.",
  },
  {
    id: "budget",
    shortLabel: "Q5 Budget",
    prompt: "Where do you sit between lowest token cost and highest accuracy, and at what volume?",
    hint: "Say whether budget comes first, balanced value, or highest accuracy at light, daily, or heavy volume.",
    placeholder: "Example: Accuracy comes first; reasonable cost around 15M tokens a month.",
  },
];

export type SampleTranscriptPreset = {
  id: string;
  label: string;
  answers: Record<ProfileQuestionId, string>;
};

export const SAMPLE_TRANSCRIPTS: readonly SampleTranscriptPreset[] = [
  {
    id: "sample-lawyer",
    label: "Sample: Contract lawyer",
    answers: {
      role: "I am a corporate lawyer reviewing M&A contracts, redlining indemnity clauses, and drafting legal memos.",
      failure: "Missing a carve-out buried in a long document or hallucinating a fake case citation.",
      inputs: "Long contracts and discovery packets of 150 to 200 pages, around 200K tokens per matter.",
      privacy: "Hosted enterprise cloud APIs are acceptable with standard confidentiality.",
      budget: "Accuracy first on client advice; balanced cost around 15M tokens a month.",
    },
  },
  {
    id: "sample-engineer",
    label: "Sample: Startup engineer (open)",
    answers: {
      role: "I work as a software developer building full-stack features and fixing repository bugs.",
      failure: "Broken multi-file patches, failing tests, or malformed tool and CLI calls.",
      inputs: "Whole codebase slices around 200K tokens plus Git, terminal commands, and JSON schema APIs.",
      privacy: "We want open-weights models we can self-host or swap without vendor lock-in.",
      budget: "Tight budget for heavy agent volume under $1 per million tokens, around 80M tokens a month.",
    },
  },
  {
    id: "sample-physician",
    label: "Sample: Hospital physician",
    answers: {
      role: "I am an internal medicine physician and clinical researcher reviewing patient charts and medical trials.",
      failure: "Unsafe clinical triage recommendations, wrong drug dosing facts, or invented medical citations.",
      inputs: "Longitudinal patient histories, lab notes, and research manuscripts up to 200K tokens.",
      privacy: "HIPAA requirements push us toward open-weights models running inside our private hospital cluster.",
      budget: "Patient safety and diagnostic accuracy come first before token price, around 15M tokens a month.",
    },
  },
];

/** Remove WebVTT headers, SRT counters, and timestamp cues from uploaded transcripts. */
export function stripTranscriptTimestamps(raw: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const cleaned: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (/^WEBVTT/i.test(t) || /^NOTE\b/i.test(t) || /^\d+$/.test(t)) continue;
    if (/^\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}/.test(t)) continue;
    cleaned.push(t);
  }
  return cleaned.join(" ").replace(/\s+/g, " ").trim();
}

const ROLE_KEYWORDS: Record<string, { phrase: string; pts: number }[]> = {
  "software-developer": [
    { phrase: "software developer", pts: 10 },
    { phrase: "software engineer", pts: 10 },
    { phrase: "programmer", pts: 8 },
    { phrase: "full-stack", pts: 7 },
    { phrase: "full stack", pts: 7 },
    { phrase: "backend", pts: 6 },
    { phrase: "frontend", pts: 6 },
    { phrase: "developer", pts: 6 },
    { phrase: "codebase", pts: 5 },
    { phrase: "github", pts: 5 },
    { phrase: "repository", pts: 5 },
    { phrase: "refactor", pts: 5 },
    { phrase: "bug", pts: 3 },
  ],
  "data-scientist": [
    { phrase: "data scientist", pts: 11 },
    { phrase: "machine learning", pts: 7 },
    { phrase: "statistical", pts: 5 },
    { phrase: "dataset", pts: 5 },
    { phrase: "experiment", pts: 4 },
    { phrase: "sql", pts: 4 },
    { phrase: "tabular", pts: 5 },
    { phrase: "data pipeline", pts: 6 },
  ],
  "infosec-analyst": [
    { phrase: "security analyst", pts: 11 },
    { phrase: "infosec", pts: 10 },
    { phrase: "cybersecurity", pts: 10 },
    { phrase: "vulnerability", pts: 6 },
    { phrase: "audit trail", pts: 5 },
    { phrase: "incident log", pts: 6 },
    { phrase: "penetration", pts: 6 },
  ],
  "mechanical-engineer": [
    { phrase: "mechanical engineer", pts: 11 },
    { phrase: "thermodynamics", pts: 7 },
    { phrase: "cad", pts: 6 },
    { phrase: "structural", pts: 5 },
    { phrase: "tolerance", pts: 5 },
    { phrase: "physics", pts: 4 },
  ],
  "web-ux-designer": [
    { phrase: "ux designer", pts: 10 },
    { phrase: "ui designer", pts: 10 },
    { phrase: "interface designer", pts: 10 },
    { phrase: "web designer", pts: 9 },
    { phrase: "css", pts: 5 },
    { phrase: "aria", pts: 5 },
    { phrase: "design token", pts: 6 },
  ],
  physician: [
    { phrase: "physician", pts: 10 },
    { phrase: "doctor", pts: 9 },
    { phrase: "internal medicine", pts: 10 },
    { phrase: "clinician", pts: 9 },
    { phrase: "differential diagnos", pts: 7 },
    { phrase: "patient chart", pts: 6 },
    { phrase: "triage", pts: 5 },
    { phrase: "patient histor", pts: 5 },
  ],
  "registered-nurse": [
    { phrase: "registered nurse", pts: 11 },
    { phrase: "nurse", pts: 8 },
    { phrase: "nursing", pts: 8 },
    { phrase: "handoff", pts: 5 },
    { phrase: "care plan", pts: 5 },
    { phrase: "patient education", pts: 5 },
  ],
  "medical-scientist": [
    { phrase: "medical scientist", pts: 11 },
    { phrase: "clinical researcher", pts: 9 },
    { phrase: "medical research", pts: 8 },
    { phrase: "medical trial", pts: 8 },
    { phrase: "biomedical", pts: 8 },
    { phrase: "molecular biology", pts: 6 },
    { phrase: "clinical trial", pts: 6 },
    { phrase: "wet-lab", pts: 6 },
    { phrase: "biochemistry", pts: 6 },
    { phrase: "manuscript", pts: 4 },
  ],
  pharmacist: [
    { phrase: "pharmacist", pts: 11 },
    { phrase: "pharmacy", pts: 9 },
    { phrase: "drug interaction", pts: 7 },
    { phrase: "drug-drug", pts: 7 },
    { phrase: "dosing", pts: 6 },
    { phrase: "prescription", pts: 6 },
    { phrase: "contraindication", pts: 6 },
  ],
  lawyer: [
    { phrase: "lawyer", pts: 10 },
    { phrase: "attorney", pts: 10 },
    { phrase: "counsel", pts: 8 },
    { phrase: "legal memo", pts: 7 },
    { phrase: "case citation", pts: 6 },
    { phrase: "contract", pts: 6 },
    { phrase: "m&a", pts: 6 },
    { phrase: "indemnity", pts: 6 },
    { phrase: "carve-out", pts: 5 },
    { phrase: "statutory", pts: 5 },
  ],
  paralegal: [
    { phrase: "paralegal", pts: 11 },
    { phrase: "legal assistant", pts: 10 },
    { phrase: "discovery binder", pts: 6 },
    { phrase: "discovery packet", pts: 6 },
    { phrase: "deposition", pts: 6 },
    { phrase: "bates", pts: 6 },
    { phrase: "privilege log", pts: 7 },
  ],
  "financial-analyst": [
    { phrase: "financial analyst", pts: 11 },
    { phrase: "investment analyst", pts: 11 },
    { phrase: "10-k", pts: 7 },
    { phrase: "earnings filing", pts: 7 },
    { phrase: "valuation", pts: 6 },
    { phrase: "equity research", pts: 7 },
    { phrase: "portfolio", pts: 5 },
  ],
  accountant: [
    { phrase: "accountant", pts: 11 },
    { phrase: "auditor", pts: 9 },
    { phrase: "cpa", pts: 10 },
    { phrase: "ledger", pts: 7 },
    { phrase: "reconcil", pts: 6 },
    { phrase: "workpaper", pts: 7 },
    { phrase: "tax return", pts: 7 },
  ],
  "product-manager": [
    { phrase: "product manager", pts: 11 },
    { phrase: "project manager", pts: 10 },
    { phrase: "roadmap", pts: 6 },
    { phrase: "acceptance criteria", pts: 6 },
    { phrase: "release checklist", pts: 5 },
    { phrase: "manage sprints", pts: 5 },
  ],
  "management-analyst": [
    { phrase: "management analyst", pts: 11 },
    { phrase: "management consultant", pts: 10 },
    { phrase: "strategy consultant", pts: 9 },
    { phrase: "operational bottleneck", pts: 7 },
    { phrase: "executive brief", pts: 6 },
  ],
  "technical-writer": [
    { phrase: "technical writer", pts: 11 },
    { phrase: "developer docs", pts: 8 },
    { phrase: "api documentation", pts: 8 },
    { phrase: "documentation", pts: 6 },
    { phrase: "style guide", pts: 6 },
    { phrase: "release notes", pts: 5 },
  ],
  journalist: [
    { phrase: "journalist", pts: 11 },
    { phrase: "reporter", pts: 9 },
    { phrase: "news analyst", pts: 10 },
    { phrase: "fact-check", pts: 7 },
    { phrase: "editorial", pts: 6 },
    { phrase: "public records", pts: 6 },
  ],
  "secondary-teacher": [
    { phrase: "teacher", pts: 9 },
    { phrase: "educator", pts: 8 },
    { phrase: "high school", pts: 7 },
    { phrase: "lesson plan", pts: 8 },
    { phrase: "classroom", pts: 7 },
    { phrase: "grading rubric", pts: 6 },
  ],
  "marketing-manager": [
    { phrase: "marketing manager", pts: 11 },
    { phrase: "marketing", pts: 7 },
    { phrase: "campaign", pts: 6 },
    { phrase: "brand voice", pts: 7 },
    { phrase: "ad spend", pts: 6 },
    { phrase: "attribution", pts: 5 },
  ],
  "customer-service": [
    { phrase: "customer service", pts: 10 },
    { phrase: "customer support", pts: 10 },
    { phrase: "support rep", pts: 9 },
    { phrase: "support ticket", pts: 7 },
    { phrase: "refund", pts: 6 },
    { phrase: "escalation", pts: 6 },
  ],
  "hr-specialist": [
    { phrase: "human resources", pts: 11 },
    { phrase: "hr specialist", pts: 11 },
    { phrase: "recruiter", pts: 8 },
    { phrase: "employee handbook", pts: 7 },
    { phrase: "interview scorecard", pts: 7 },
    { phrase: "onboarding", pts: 5 },
  ],
};

const CAPABILITY_SIGNALS: Record<string, { patterns: RegExp[]; boost: number }> = {
  swe_bench_verified: {
    patterns: [
      /multi-file\s+patch\w*|multi-file\s+bug\w*|repository\s+bug\w*|broken\s+patch\w*|pull\s+request\w*|failing\s+test\w*|codebase\w*/gi,
      /\brepositor(?:y|ies)\b|\bdebug(?:ging)?\b|\brefactor(?:ing)?\b|\bgithub\b/gi,
    ],
    boost: 10,
  },
  humaneval_plus: {
    patterns: [/\bpython\b|\bscript(?:ing|s)?\b|\bunit\s+test\w*|\bfunction\s+synthes\w*/gi],
    boost: 7,
  },
  bsr: {
    patterns: [
      /multi-step\s+reason\w*|quantitative\b|reconcil\w*|audit\w*|valuation\b|logic\b|calculation\w*|algebra\b/gi,
    ],
    boost: 8,
  },
  mmlu_pro: {
    patterns: [/\bstatutory\b|\bacademic\b|\bcurriculum\b|\btextbook\w*|\bpolicy\s+clause\w*|\bguideline\w*/gi],
    boost: 6,
  },
  gpqa_diamond: {
    patterns: [
      /\bclinical\s+trial\w*|\bmolecular\b|\bthermodynamic\w*|\bphysics\b|\bchemistry\b|\bbiology\b|\bresearch\s+manuscript\w*/gi,
    ],
    boost: 9,
  },
  simpleqa: {
    patterns: [
      /hallucinat\w*|fake\s+\w+\s+citation\w*|invented\s+\w+\s+citation\w*|case\s+citation\w*|fact-check\w*|wrong\s+drug\s+dosing\s+facts?|wrong\s+numbers?\b|misstate\w*|factual\s+precision/gi,
    ],
    boost: 12,
  },
  ruler: {
    patterns: [
      /long\s+contracts?|long\s+documents?|discovery\s+(?:packets?|binders?)|patient\s+(?:charts?|histories?)|buried\s+in|page\s+\d+|10-k\w*|whole\s+codebase\b|\b(?:128k|200k|1m|million)\s+tokens?/gi,
    ],
    boost: 13,
  },
  ifeval: {
    patterns: [
      /\bstrict\s+format\w*|\bjson\s+schema\w*|\bmarkdown\b|\bstyle\s+guide\w*|\btemplate\w*|\bcompliance\s+rules?|\bword\s+count\w*/gi,
    ],
    boost: 10,
  },
  bfcl: {
    patterns: [
      /\btool\s+(?:and\s+cli\s+)?calls?\b|\bfunction\s+calls?\b|\bshell\b|\bcli\b|\bterminal\b|\bapi\s+schemas?|\bcrm\b|\bticketing\b/gi,
    ],
    boost: 11,
  },
  healthbench: {
    patterns: [
      /\bclinical\s+triage\b|\bpatient\s+safety\b|\bpatient\s+charts?\b|\bmedical\s+trials?\b|\binternal\s+medicine\b|\bdrug\s+dosing\b|\bdiagnos(?:tic|is)\b|\bnurs(?:e|ing)\b/gi,
    ],
    boost: 14,
  },
};

function findMatchPhrase(text: string, regexes: RegExp[]): string[] {
  const found: string[] = [];
  for (const rx of regexes) {
    const flags = rx.flags.includes("g") ? rx.flags : `${rx.flags}g`;
    const copy = new RegExp(rx.source, flags);
    let m: RegExpExecArray | null;
    while ((m = copy.exec(text)) !== null) {
      const phrase = m[0].trim();
      if (phrase && !found.some((x) => x.toLowerCase() === phrase.toLowerCase())) {
        found.push(phrase);
      }
      if (found.length >= 3) return found;
    }
  }
  return found;
}

function normalizeWeightsLocal(
  rawWeights: Record<string, number>,
  benchmarks: ScoreBenchmark[],
): Record<string, number> {
  let sum = 0;
  for (const b of benchmarks) {
    const v = rawWeights[b.id];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) sum += v;
  }
  const out: Record<string, number> = {};
  for (const b of benchmarks) {
    const v = rawWeights[b.id];
    out[b.id] = sum > 0 && typeof v === "number" && v > 0 ? v / sum : 0;
  }
  return out;
}

/** Deterministically infer an occupation baseline, ranked benchmark priorities, and operational constraints from voice/text Q&A. */
export function analyzeProfileTranscript(
  input: { answers: Partial<Record<ProfileQuestionId, string>>; freeformTranscript?: string },
  occupations: OccupationProfile[],
  benchmarks: ScoreBenchmark[],
): UserProfilePriority {
  const roleText = (input.answers.role ?? "").trim();
  const failureText = (input.answers.failure ?? "").trim();
  const inputsText = (input.answers.inputs ?? "").trim();
  const privacyText = (input.answers.privacy ?? "").trim();
  const budgetText = (input.answers.budget ?? "").trim();
  const freeText = stripTranscriptTimestamps(input.freeformTranscript ?? "");

  const allParts = [roleText, failureText, inputsText, privacyText, budgetText, freeText].filter(Boolean);
  const fullText = allParts.join(" ").trim();
  const lowerAll = fullText.toLowerCase();
  const lowerRole = `${roleText} ${freeText}`.toLowerCase();
  const emphasisLower = `${failureText} ${inputsText} ${freeText}`.toLowerCase();

  if (!fullText) {
    const fallback = occupations[0];
    const defaultWeights: Record<string, number> = {};
    for (const b of benchmarks) defaultWeights[b.id] = Math.round(b.weight * 100);
    return {
      hasSignals: false,
      primaryRoleId: fallback?.id ?? "custom",
      primaryRoleTitle: fallback?.title ?? "General",
      blendRoleId: null,
      blendRoleTitle: null,
      blendPct: 0,
      weights: defaultWeights,
      priorities: [],
      constraints: {
        access: "all",
        accessReason: null,
        maxPrice: null,
        priceReason: null,
        minContext: null,
        contextReason: null,
        costPriority: "balanced",
        monthlyMillionsHint: 15,
      },
      summary: "Answer the voice Q&A questions or paste a transcript to derive your personal benchmark priority.",
      matchedQuotes: [],
    };
  }

  // 1. Score all occupations cleanly
  const roleScores = occupations.map((occ) => {
    let score = 0;
    const kwList = ROLE_KEYWORDS[occ.id] ?? [];
    for (const { phrase, pts } of kwList) {
      if (lowerRole.includes(phrase)) score += pts * 2;
      else if (lowerAll.includes(phrase)) score += pts;
    }
    if (lowerAll.includes(occ.soc.toLowerCase())) score += 15;
    if (lowerRole.includes(occ.title.toLowerCase())) score += 12;
    return { occ, score };
  });

  roleScores.sort((a, b) => b.score - a.score);
  const topRole = roleScores[0];
  const secondRole = roleScores[1];
  const matchedPrimary = topRole && topRole.score > 0 ? topRole.occ : undefined;
  const matchedSecondary =
    matchedPrimary &&
    secondRole &&
    secondRole.occ.id !== matchedPrimary.id &&
    secondRole.score >= Math.max(8, topRole.score * 0.45)
      ? secondRole.occ
      : undefined;

  const blendPct = matchedSecondary ? 25 : 0;

  // 2. Compute baseline weights from primary (+ optional blend), then apply explicit capability signals
  const rawWeights: Record<string, number> = {};
  for (const b of benchmarks) {
    if (matchedPrimary && matchedSecondary) {
      const w1 = matchedPrimary.weights[b.id] ?? 0;
      const w2 = matchedSecondary.weights[b.id] ?? 0;
      rawWeights[b.id] = Math.round(0.75 * w1 + 0.25 * w2);
    } else if (matchedPrimary) {
      rawWeights[b.id] = matchedPrimary.weights[b.id] ?? 0;
    } else {
      rawWeights[b.id] = Math.round(b.weight * 100);
    }
  }

  const evidenceByBench: Record<string, string[]> = {};
  const allQuotes: string[] = [];

  for (const b of benchmarks) {
    const signal = CAPABILITY_SIGNALS[b.id];
    if (!signal) continue;
    const emphasisHits = findMatchPhrase(emphasisLower, signal.patterns);
    const generalHits = emphasisHits.length > 0 ? emphasisHits : findMatchPhrase(fullText, signal.patterns);
    if (generalHits.length > 0) {
      evidenceByBench[b.id] = generalHits;
      for (const q of generalHits) {
        if (!allQuotes.some((x) => x.toLowerCase() === q.toLowerCase()) && allQuotes.length < 8) {
          allQuotes.push(q);
        }
      }
      const boost = emphasisHits.length > 0 ? signal.boost : Math.round(signal.boost * 0.6);
      rawWeights[b.id] = Math.min(100, (rawWeights[b.id] ?? 0) + boost);
    } else if ((rawWeights[b.id] ?? 0) > 0 && matchedPrimary) {
      evidenceByBench[b.id] = [`${matchedPrimary.title} baseline`];
    }
  }

  // Normalize integer weights nicely so they are clean percentages summing near 100
  const frac = normalizeWeightsLocal(rawWeights, benchmarks);
  const weights: Record<string, number> = {};
  for (const b of benchmarks) {
    weights[b.id] = Math.round(frac[b.id] * 100);
  }

  // Recompute normalized shares from clean integer weights for UI parity
  const cleanShares = normalizeWeightsLocal(weights, benchmarks);
  const rankedActive = benchmarks
    .filter((b) => weights[b.id] > 0)
    .sort((a, b) => cleanShares[b.id] - cleanShares[a.id] || a.name.localeCompare(b.name));

  const priorities: PriorityItem[] = rankedActive.map((b, idx) => {
    const sharePct = Math.round(cleanShares[b.id] * 100);
    const tier: PriorityTier =
      idx === 0 || (idx === 1 && sharePct >= 22) ? "P1" : idx <= 2 || sharePct >= 14 ? "P2" : "P3";
    return {
      rank: idx + 1,
      benchmarkId: b.id,
      directoryId: b.directoryId,
      short: b.short,
      name: b.name,
      category: b.category,
      weight: weights[b.id],
      sharePct,
      tier,
      evidence: evidenceByBench[b.id] ?? [],
    };
  });

  // 3. Extract operational constraints (access, context, budget/volume)
  const privLower = `${privacyText} ${freeText}`.toLowerCase();
  let access: AccessFilter = "all";
  let accessReason: string | null = null;
  const openMatch = privLower.match(
    /\b(?:open[- ]weights?|open[- ]source|self-host(?:ed|ing)?|on-prem(?:ise)?|air-gapped|private\s+(?:cluster|cloud)|hipaa|local\s+(?:model|server|gpu))\b/i,
  );
  const closedMatch = privLower.match(/\b(?:proprietary\s+only|closed[- ]weights?\s+only)\b/i);
  if (openMatch) {
    access = "open";
    accessReason = `Open weights required ("${openMatch[0]}")`;
  } else if (closedMatch) {
    access = "closed";
    accessReason = `Proprietary only ("${closedMatch[0]}")`;
  }

  const ctxLower = `${inputsText} ${freeText}`.toLowerCase();
  let minContext: number | null = matchedPrimary && matchedPrimary.minContext >= 200000 ? 200000 : null;
  let contextReason: string | null = minContext ? `${matchedPrimary?.title} suggests 200K+` : null;
  const millionMatch = ctxLower.match(/\b(?:1m|1\s+million|million\s+tokens)\b/i);
  const highCtxMatch = ctxLower.match(
    /\b(?:200k|128k\s+to\s+200k|long\s+contracts?|discovery\s+(?:packets?|binders?)|whole\s+codebase\w*|entire\s+repo\w*|10-k|long\s+pdfs?|manuscripts?)\b/i,
  );
  if (millionMatch) {
    minContext = 1000000;
    contextReason = `Long context ("${millionMatch[0]}")`;
  } else if (highCtxMatch) {
    minContext = 200000;
    contextReason = `Long context ("${highCtxMatch[0]}")`;
  }

  const budLower = `${budgetText} ${freeText}`.toLowerCase();
  let maxPrice: number | null = null;
  let priceReason: string | null = null;
  let costPriority: CostPriority = "balanced";
  let monthlyMillionsHint = 15;

  if (/\b(?:80m|heavy\s+agent|high\s+volume|millions\s+of\s+calls)\b/i.test(budLower)) {
    monthlyMillionsHint = 80;
  } else if (/\b(?:2m|light\s+(?:usage|volume)|occasional)\b/i.test(budLower)) {
    monthlyMillionsHint = 2;
  }

  const budgetFirstMatch = budLower.match(
    /\b(?:tight\s+budget|lowest\s+(?:token\s+)?cost|cheapest|under\s*\$1|cost\s+first|pennies)\b/i,
  );
  const accuracyFirstMatch = budLower.match(
    /\b(?:accuracy\s+(?:comes?\s+)?first|best\s+quality|cost\s+no\s+object|safety\s+and\s+diagnostic\s+accuracy)\b/i,
  );
  const balancedMatch = budLower.match(/\b(?:balanced|reasonable\s+cost|value|under\s*\$3)\b/i);

  if (budgetFirstMatch) {
    costPriority = "budget-first";
    maxPrice = 1;
    priceReason = `Cost cap <= $1/1M ("${budgetFirstMatch[0]}")`;
    if (monthlyMillionsHint === 15) monthlyMillionsHint = 80;
  } else if (accuracyFirstMatch) {
    costPriority = "accuracy-first";
    maxPrice = null;
    priceReason = `Accuracy first ("${accuracyFirstMatch[0]}")`;
  } else if (balancedMatch) {
    costPriority = "balanced";
    maxPrice = 3;
    priceReason = `Balanced budget <= $3/1M ("${balancedMatch[0]}")`;
  }

  const primaryRoleId = matchedPrimary?.id ?? (occupations[0]?.id ?? "custom");
  const primaryRoleTitle = matchedPrimary?.title ?? "Custom profile";
  const topTwo = priorities
    .slice(0, 2)
    .map((p) => `${p.short} (${p.sharePct}%)`)
    .join(" and ");

  const roleDesc = matchedSecondary
    ? `${100 - blendPct}% ${primaryRoleTitle} + ${blendPct}% ${matchedSecondary.title}`
    : primaryRoleTitle;
  const summary = `Priority profile for ${roleDesc}: ${topTwo || "balanced general tests"} top your queue${
    access === "open" ? ", filtered to open-weights models" : ""
  }${minContext ? `, with >= ${minContext >= 1_000_000 ? "1M" : "200K"} context` : ""}.`;

  return {
    hasSignals: true,
    primaryRoleId,
    primaryRoleTitle,
    blendRoleId: matchedSecondary?.id ?? null,
    blendRoleTitle: matchedSecondary?.title ?? null,
    blendPct,
    weights,
    priorities,
    constraints: {
      access,
      accessReason,
      maxPrice,
      priceReason,
      minContext,
      contextReason,
      costPriority,
      monthlyMillionsHint,
    },
    summary,
    matchedQuotes: allQuotes,
  };
}

/** Score and rank all benchmarks in data/benchmarks.json against a derived UserProfilePriority. */
export function rankDirectoryByPriority(
  directoryBenchmarks: DirectoryBenchmarkLite[],
  priority: UserProfilePriority | null,
  occupations: OccupationProfile[],
): Record<string, DirectoryPriorityMatch> {
  const out: Record<string, DirectoryPriorityMatch> = {};
  if (!priority || !priority.hasSignals) {
    for (const b of directoryBenchmarks) {
      out[b.id] = { tier: null, score: 0, reason: null };
    }
    return out;
  }

  const primaryRole = occupations.find((o) => o.id === priority.primaryRoleId);
  const blendRole = priority.blendRoleId ? occupations.find((o) => o.id === priority.blendRoleId) : undefined;

  const priorityByDirId = new Map<string, PriorityItem>();
  for (const item of priority.priorities) {
    if (item.directoryId) priorityByDirId.set(item.directoryId, item);
  }

  const primaryRecs = new Set(primaryRole?.recommendedBenchmarks ?? []);
  const blendRecs = new Set(blendRole?.recommendedBenchmarks ?? []);
  const topTerms = priority.priorities
    .slice(0, 3)
    .flatMap((p) => [p.name.toLowerCase(), p.short.toLowerCase(), p.category.toLowerCase()])
    .filter((t) => t.length >= 3);

  for (const b of directoryBenchmarks) {
    const direct = priorityByDirId.get(b.id);
    if (direct) {
      const base = direct.tier === "P1" ? 95 : direct.tier === "P2" ? 80 : 65;
      out[b.id] = {
        tier: direct.tier,
        score: Math.min(100, base + Math.round(direct.sharePct * 0.15)),
        reason: `${direct.tier} scored axis (${direct.sharePct}%)`,
      };
      continue;
    }

    if (primaryRecs.has(b.id)) {
      out[b.id] = {
        tier: "P1",
        score: 88,
        reason: `Recommended for ${primaryRole?.title ?? priority.primaryRoleTitle}`,
      };
      continue;
    }

    if (blendRecs.has(b.id)) {
      out[b.id] = {
        tier: "P2",
        score: 76,
        reason: `Recommended for ${blendRole?.title ?? "secondary role"}`,
      };
      continue;
    }

    if (b.aiRunnable && (b.status === "active" || b.status === "dynamic")) {
      const hay = `${b.name} ${b.domain} ${b.measures}`.toLowerCase();
      const hitTerm = topTerms.find((t) => hay.includes(t));
      if (hitTerm) {
        out[b.id] = {
          tier: "P3",
          score: 58,
          reason: `Aligns with top priority (${hitTerm})`,
        };
        continue;
      }
      out[b.id] = {
        tier: "P3",
        score: 42,
        reason: "Active AI evaluation",
      };
      continue;
    }

    out[b.id] = { tier: null, score: 0, reason: null };
  }

  return out;
}

export function formatTranscriptMarkdown(
  answers: Partial<Record<ProfileQuestionId, string>>,
  freeformTranscript: string,
  priority: UserProfilePriority,
): string {
  const lines: string[] = [
    "# Baking Soda Profile Q&A & Priority Summary",
    "",
    `Summary: ${priority.summary}`,
    "",
    "## Profile Q&A Transcript",
    "",
  ];

  for (const q of PROFILE_QUESTIONS) {
    const ans = (answers[q.id] ?? "").trim();
    lines.push(`### ${q.shortLabel}: ${q.prompt}`);
    lines.push(ans || "(not answered)");
    lines.push("");
  }

  const cleanFree = stripTranscriptTimestamps(freeformTranscript);
  if (cleanFree) {
    lines.push("### Additional Transcript Notes");
    lines.push(cleanFree);
    lines.push("");
  }

  lines.push("## Derived User Profile Priority");
  lines.push("");
  for (const p of priority.priorities) {
    const ev = p.evidence.length > 0 ? ` (evidence: ${p.evidence.join(", ")})` : "";
    lines.push(`- [${p.tier}] #${p.rank} ${p.name} (${p.sharePct}%)${ev}`);
  }
  lines.push("");
  lines.push(`- Access filter: ${priority.constraints.access}`);
  lines.push(`- Context floor: ${priority.constraints.minContext ?? "any"}`);
  lines.push(`- Price cap: ${priority.constraints.maxPrice !== null ? `$${priority.constraints.maxPrice}/1M` : "none"}`);
  lines.push(`- Cost priority: ${priority.constraints.costPriority}`);
  return lines.join("\n");
}
