"use client";

import Link from "next/link";
import { Fragment, useMemo, useRef, useState, useSyncExternalStore } from "react";
import ProfileQA from "@/components/ProfileQA";
import ScoreVsCost, { valueFinding } from "@/components/ScoreVsCost";
import type { DirectoryBenchmark } from "@/lib/benchmarks";
import type { Benchmark, Model, RankedModel } from "@/lib/data";
import { getOccupationFamilies } from "@/lib/occupations";
import {
  getActivePriorityServerSnapshot,
  getActivePrioritySnapshot,
  parseStoredPriority,
  subscribeActivePriority,
} from "@/lib/priorityStore";
import type { UserProfilePriority } from "@/lib/profileInterview";
import {
  blendOccupationWeights,
  buildOccupationMatrix,
  buildOccupationSuiteJson,
  compareModelsForWeights,
  CUSTOM_ROLE_ID,
  decodeProfileParams,
  encodeProfileParams,
  estimateMonthlyCost,
  filterPersonalModels,
  normalizeWeights,
  parseLocalResultsJson,
  roleWeightsMap,
  scoreModelsForWeights,
  type AccessFilter,
  type LocalResultsOverlay,
  type OccupationProfile,
  type PersonalRankedModel,
  type ProfileState,
} from "@/lib/scoring";

type SortKey = "rank" | "rankDelta" | "name" | "personalScore" | "blendedPrice" | "context" | string;
type Sort = { key: SortKey; dir: 1 | -1 };

type SavedProfile = {
  id: string;
  name: string;
  roleId: string;
  blendRoleId: string | null;
  blendPct: number;
  weights: Record<string, number>;
  access: AccessFilter;
  maxPrice: number | null;
  minContext: number | null;
};

const URL_EVENT = "nacho3-occupation-url";
const PROFILES_KEY = "nacho3-saved-profiles";
const PROFILES_EVENT = "nacho3-profiles-change";
const ASCENDING_FIRST = new Set<SortKey>(["name", "rank", "blendedPrice"]);
const fmtCtx = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${Math.round(n / 1000)}K`);
const fmtPrice = (n: number) => `$${n.toFixed(2)}`;
const fmtUsd = (n: number) => (n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

function subscribeSearch(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener(URL_EVENT, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(URL_EVENT, cb);
  };
}

const getSearchSnapshot = () => window.location.search;
const getSearchServerSnapshot = () => "";

function subscribeProfiles(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(PROFILES_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PROFILES_EVENT, cb);
  };
}

function getProfilesSnapshot(): string {
  try {
    return localStorage.getItem(PROFILES_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

const getProfilesServerSnapshot = () => "[]";

function persistSavedProfiles(profiles: SavedProfile[]) {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
  window.dispatchEvent(new Event(PROFILES_EVENT));
}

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
        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap hover:text-ink ${active ? "text-ink" : ""
          }`}
      >
        {children}
        <span className={`text-[10px] ${active ? "" : "opacity-30"}`}>{active && sort.dir === 1 ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}

function getRowSortValue(m: PersonalRankedModel, key: SortKey): string | number {
  if (key === "name") return m.name.toLowerCase();
  if (key === "rank") return m.personalRank;
  if (key === "rankDelta") return m.rankDelta;
  if (key === "personalScore") return m.personalScore;
  if (key === "blendedPrice") return m.blendedPrice;
  if (key === "context") return m.context;
  return m.scores[key] ?? -1;
}

function priorityToProfileState(priority: UserProfilePriority): ProfileState {
  return {
    roleId: priority.primaryRoleId,
    blendRoleId: priority.blendRoleId,
    blendPct: priority.blendPct,
    weights: { ...priority.weights },
    access: priority.constraints.access,
    maxPrice: priority.constraints.maxPrice,
    minContext: priority.constraints.minContext,
  };
}

export default function OccupationScorer({
  models,
  benchmarks,
  occupations,
  directoryBenchmarks,
}: {
  models: Model[];
  benchmarks: Benchmark[];
  occupations: OccupationProfile[];
  directoryBenchmarks: DirectoryBenchmark[];
}) {
  const urlSearch = useSyncExternalStore(subscribeSearch, getSearchSnapshot, getSearchServerSnapshot);
  const storedPriorityRaw = useSyncExternalStore(
    subscribeActivePriority,
    getActivePrioritySnapshot,
    getActivePriorityServerSnapshot,
  );
  const savedProfilesRaw = useSyncExternalStore(
    subscribeProfiles,
    getProfilesSnapshot,
    getProfilesServerSnapshot,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [override, setOverride] = useState<{ forSearch: string; profile: ProfileState } | null>(null);
  const [roleQuery, setRoleQuery] = useState("");
  const [familyFilter, setFamilyFilter] = useState("all");
  const [matrixFamily, setMatrixFamily] = useState("all");
  const [showAllCols, setShowAllCols] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "personalScore", dir: -1 });
  const [profileNameInput, setProfileNameInput] = useState("");
  const [compareAId, setCompareAId] = useState<string | null>(null);
  const [compareBId, setCompareBId] = useState<string | null>(null);
  const [monthlyOverride, setMonthlyOverride] = useState<number | null>(null);
  const [localOverlay, setLocalOverlay] = useState<{ fileName: string; data: LocalResultsOverlay } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const storedSession = useMemo(() => parseStoredPriority(storedPriorityRaw), [storedPriorityRaw]);
  const monthlyMillions = monthlyOverride ?? storedSession?.priority.constraints.monthlyMillionsHint ?? 15;

  const activeModels = useMemo(() => (localOverlay ? localOverlay.data.models : models), [localOverlay, models]);
  const activeCatalog = useMemo(
    () => (localOverlay ? localOverlay.data.benchmarks : benchmarks),
    [localOverlay, benchmarks],
  );

  const profile = useMemo(() => {
    if (override && override.forSearch === urlSearch) return override.profile;
    if (!urlSearch && storedSession?.priority.hasSignals) {
      return priorityToProfileState(storedSession.priority);
    }
    return decodeProfileParams(urlSearch, occupations, activeCatalog, "software-developer");
  }, [override, urlSearch, storedSession, occupations, activeCatalog]);

  const effectiveWeights = useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of activeCatalog) {
      if (typeof profile.weights[b.id] === "number") {
        out[b.id] = profile.weights[b.id];
      } else if (localOverlay && b.weight > 0) {
        out[b.id] = Math.round(b.weight * 100);
      } else {
        out[b.id] = 0;
      }
    }
    return out;
  }, [activeCatalog, profile.weights, localOverlay]);

  const savedProfiles = useMemo<SavedProfile[]>(() => {
    try {
      const parsed = JSON.parse(savedProfilesRaw);
      return Array.isArray(parsed) ? (parsed as SavedProfile[]) : [];
    } catch {
      return [];
    }
  }, [savedProfilesRaw]);

  const families = useMemo(() => getOccupationFamilies(occupations), [occupations]);
  const directoryById = useMemo(
    () => new Map(directoryBenchmarks.map((b) => [b.id, b])),
    [directoryBenchmarks],
  );
  const selectedRole = useMemo(
    () => occupations.find((o) => o.id === profile.roleId),
    [occupations, profile.roleId],
  );
  const blendRole = useMemo(
    () =>
      selectedRole && profile.blendRoleId && profile.blendRoleId !== selectedRole.id
        ? occupations.find((o) => o.id === profile.blendRoleId)
        : undefined,
    [occupations, selectedRole, profile.blendRoleId],
  );

  const visibleOccupations = useMemo(() => {
    const q = roleQuery.trim().toLowerCase();
    return occupations
      .filter((o) => familyFilter === "all" || o.family === familyFilter)
      .filter(
        (o) =>
          !q ||
          o.title.toLowerCase().includes(q) ||
          o.soc.toLowerCase().includes(q) ||
          o.family.toLowerCase().includes(q) ||
          o.summary.toLowerCase().includes(q) ||
          o.tasks.some((t) => t.toLowerCase().includes(q)),
      );
  }, [occupations, familyFilter, roleQuery]);

  function updateLocalProfile(next: ProfileState) {
    setCopiedLink(false);
    setOverride({ forSearch: urlSearch, profile: next });
  }

  function commitUrlProfile(next: ProfileState) {
    setCopiedLink(false);
    const nextSearch = encodeProfileParams(next, occupations, activeCatalog);
    setOverride({ forSearch: nextSearch, profile: next });
    try {
      window.history.replaceState(null, "", `${window.location.pathname}${nextSearch}${window.location.hash}`);
      window.dispatchEvent(new Event(URL_EVENT));
    } catch {
      // Ignore history throttling in restricted environments.
    }
  }

  function selectRole(role: OccupationProfile, scrollToPicker = false) {
    const nextBlend = role.id === profile.blendRoleId ? null : profile.blendRoleId;
    const blendTarget = nextBlend ? occupations.find((o) => o.id === nextBlend) : undefined;
    const pct = blendTarget ? (profile.blendPct > 0 ? profile.blendPct : 25) : 0;
    const weights =
      blendTarget && pct > 0
        ? blendOccupationWeights(role, blendTarget, pct, activeCatalog)
        : roleWeightsMap(role, activeCatalog);
    commitUrlProfile({
      ...profile,
      roleId: role.id,
      blendRoleId: blendTarget ? blendTarget.id : null,
      blendPct: pct,
      weights,
    });
    if (scrollToPicker) {
      document.getElementById("picker")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function selectCustomRole() {
    commitUrlProfile({
      ...profile,
      roleId: CUSTOM_ROLE_ID,
      blendRoleId: null,
      blendPct: 0,
      weights: effectiveWeights,
    });
  }

  function setSecondaryBlend(targetId: string) {
    if (!selectedRole) return;
    if (!targetId) {
      commitUrlProfile({
        ...profile,
        blendRoleId: null,
        blendPct: 0,
        weights: roleWeightsMap(selectedRole, activeCatalog),
      });
      return;
    }
    const secondary = occupations.find((o) => o.id === targetId);
    if (!secondary) return;
    const pct = profile.blendPct > 0 ? profile.blendPct : 25;
    commitUrlProfile({
      ...profile,
      blendRoleId: secondary.id,
      blendPct: pct,
      weights: blendOccupationWeights(selectedRole, secondary, pct, activeCatalog),
    });
  }

  function updateBlendPct(nextPct: number) {
    if (!selectedRole || !blendRole) return;
    const clamped = Math.max(5, Math.min(50, Math.round(nextPct)));
    updateLocalProfile({
      ...profile,
      blendPct: clamped,
      weights: blendOccupationWeights(selectedRole, blendRole, clamped, activeCatalog),
    });
  }

  function updateWeight(benchmarkId: string, val: number) {
    const clamped = Number.isFinite(val) ? Math.max(0, Math.min(100, Math.round(val))) : 0;
    updateLocalProfile({
      ...profile,
      weights: { ...effectiveWeights, [benchmarkId]: clamped },
    });
  }

  function resetRoleWeights() {
    if (!selectedRole) return;
    commitUrlProfile({
      ...profile,
      blendRoleId: null,
      blendPct: 0,
      weights: roleWeightsMap(selectedRole, activeCatalog),
    });
  }

  function setEqualWeights() {
    const equal: Record<string, number> = {};
    for (const b of activeCatalog) equal[b.id] = 10;
    updateLocalProfile({ ...profile, blendRoleId: null, blendPct: 0, weights: equal });
  }

  async function copyShareLink() {
    const toEncode: ProfileState = { ...profile, weights: effectiveWeights };
    const nextSearch = encodeProfileParams(toEncode, occupations, activeCatalog);
    commitUrlProfile(toEncode);
    try {
      const url = `${window.location.origin}${window.location.pathname}${nextSearch}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures in headless or restricted contexts.
    }
  }

  function downloadSuite() {
    const label =
      selectedRole && blendRole && profile.blendPct > 0
        ? `${selectedRole.title} (${100 - profile.blendPct}%) + ${blendRole.title} (${profile.blendPct}%)`
        : (selectedRole?.title ?? "Custom role");
    const suiteText = buildOccupationSuiteJson(
      label,
      selectedRole?.soc ?? null,
      effectiveWeights,
      activeCatalog,
      directoryById,
    );
    const blob = new Blob([suiteText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedRole ? selectedRole.id : "custom"}-suite.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function saveCurrentProfile(e: React.FormEvent) {
    e.preventDefault();
    const rawName = profileNameInput.trim();
    const defaultName = selectedRole
      ? blendRole && profile.blendPct > 0
        ? `${selectedRole.title} + ${blendRole.title}`
        : selectedRole.title
      : "Custom mix";
    const name = rawName || defaultName;
    const nextEntry: SavedProfile = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      roleId: profile.roleId,
      blendRoleId: profile.blendRoleId,
      blendPct: profile.blendPct,
      weights: { ...effectiveWeights },
      access: profile.access,
      maxPrice: profile.maxPrice,
      minContext: profile.minContext,
    };
    persistSavedProfiles([nextEntry, ...savedProfiles.slice(0, 9)]);
    setProfileNameInput("");
  }

  function loadSavedProfile(saved: SavedProfile) {
    commitUrlProfile({
      roleId: saved.roleId,
      blendRoleId: saved.blendRoleId,
      blendPct: saved.blendPct,
      weights: { ...saved.weights },
      access: saved.access,
      maxPrice: saved.maxPrice,
      minContext: saved.minContext,
    });
  }

  function deleteSavedProfile(id: string) {
    persistSavedProfiles(savedProfiles.filter((p) => p.id !== id));
  }

  async function handleResultsFile(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseLocalResultsJson(text, benchmarks);
      if (!res.ok) {
        setLocalError(res.error);
        return;
      }
      setLocalError(null);
      setLocalOverlay({ fileName: file.name, data: res.data });
      setCompareAId(null);
      setCompareBId(null);
    } catch {
      setLocalError("Could not read the selected file.");
    }
  }

  const shares = useMemo(() => normalizeWeights(effectiveWeights, activeCatalog), [effectiveWeights, activeCatalog]);
  const totalRawWeight = useMemo(
    () => activeCatalog.reduce((sum, b) => sum + (effectiveWeights[b.id] ?? 0), 0),
    [activeCatalog, effectiveWeights],
  );

  const rankedAll = useMemo(
    () => scoreModelsForWeights(activeModels, activeCatalog, effectiveWeights),
    [activeModels, activeCatalog, effectiveWeights],
  );

  const filteredModels = useMemo(
    () =>
      filterPersonalModels(rankedAll, {
        access: profile.access,
        maxPrice: profile.maxPrice,
        minContext: profile.minContext,
      }),
    [rankedAll, profile.access, profile.maxPrice, profile.minContext],
  );

  const sortedModels = useMemo(() => {
    return [...filteredModels].sort((a, b) => {
      const va = getRowSortValue(a, sort.key);
      const vb = getRowSortValue(b, sort.key);
      if (va < vb) return -1 * sort.dir;
      if (va > vb) return 1 * sort.dir;
      return a.blendedPrice - b.blendedPrice;
    });
  }, [filteredModels, sort]);

  const activeBenchmarks = useMemo(() => {
    const weighted = activeCatalog
      .filter((b) => shares[b.id] > 0)
      .sort((a, b) => shares[b.id] - shares[a.id]);
    if (showAllCols) return activeCatalog;
    return weighted.length > 0 ? weighted : activeCatalog.slice(0, 5);
  }, [activeCatalog, shares, showAllCols]);

  const bestInCols = useMemo(() => {
    const pool = filteredModels.length > 0 ? filteredModels : rankedAll;
    const out: Record<string, number> = {
      personalScore: pool.length > 0 ? Math.max(...pool.map((m) => m.personalScore)) : 0,
    };
    for (const b of activeBenchmarks) {
      out[b.id] = pool.length > 0 ? Math.max(...pool.map((m) => m.scores[b.id] ?? 0)) : 0;
    }
    return out;
  }, [filteredModels, rankedAll, activeBenchmarks]);

  const topPick = filteredModels[0];
  const bestOpen = filteredModels.find((m) => m.open);
  const bestValue =
    filteredModels.length > 0
      ? [...filteredModels].sort((a, b) => {
        const va = a.blendedPrice > 0 ? a.personalScore / a.blendedPrice : a.personalScore;
        const vb = b.blendedPrice > 0 ? b.personalScore / b.blendedPrice : b.personalScore;
        return vb - va;
      })[0]
      : undefined;

  const comparePool = filteredModels.length >= 2 ? filteredModels : rankedAll;
  const effectiveA = useMemo(
    () => comparePool.find((m) => m.id === compareAId) ?? comparePool[0],
    [comparePool, compareAId],
  );
  const effectiveB = useMemo(() => {
    if (!effectiveA) return undefined;
    const picked = comparePool.find((m) => m.id === compareBId && m.id !== effectiveA.id);
    if (picked) return picked;
    return comparePool.find((m) => m.open && m.id !== effectiveA.id) ?? comparePool.find((m) => m.id !== effectiveA.id) ?? effectiveA;
  }, [comparePool, compareBId, effectiveA]);

  const comparison = useMemo(
    () =>
      effectiveA && effectiveB
        ? compareModelsForWeights(effectiveA, effectiveB, activeCatalog, effectiveWeights)
        : null,
    [effectiveA, effectiveB, activeCatalog, effectiveWeights],
  );

  const matrixRows = useMemo(
    () => buildOccupationMatrix(activeModels, activeCatalog, occupations),
    [activeModels, activeCatalog, occupations],
  );
  const filteredMatrixRows = useMemo(
    () => (matrixFamily === "all" ? matrixRows : matrixRows.filter((r) => r.occupation.family === matrixFamily)),
    [matrixRows, matrixFamily],
  );

  const chartModels = useMemo<RankedModel[]>(
    () =>
      filteredModels.map((m) => ({
        ...m,
        rank: m.personalRank,
        sodaScore: m.personalScore,
      })),
    [filteredModels],
  );

  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: ASCENDING_FIRST.has(key) ? 1 : -1 },
    );
  const th = { sort, onToggle: toggleSort };

  const formatDelta = (d: number) => (d > 0 ? `+${d} vs general` : d < 0 ? `${d} vs general` : "Same as general rank");

  const activeHeading = selectedRole
    ? blendRole && profile.blendPct > 0
      ? `${100 - profile.blendPct}% ${selectedRole.title} + ${profile.blendPct}% ${blendRole.title}`
      : selectedRole.title
    : "Custom weights";

  function handleApplyPriority(priority: UserProfilePriority) {
    if (!priority.hasSignals) return;
    setMonthlyOverride(priority.constraints.monthlyMillionsHint);
    commitUrlProfile(priorityToProfileState(priority));
  }

  return (
    <>
      <ProfileQA
        mode="occupations"
        occupations={occupations}
        benchmarks={activeCatalog}
        onApplyPriority={handleApplyPriority}
      />

      <section id="picker" className="mx-auto max-w-7xl scroll-mt-4 px-4 py-10 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">2. Fine-tune occupation &amp; benchmark weights</h2>
            <p className="text-sm text-muted">
              Review or override the O*NET role match from your Q&amp;A, blend a second role, or adjust individual
              benchmark sliders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Load local results.json file"
              onChange={(e) => {
                void handleResultsFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-accent shadow-border hover:shadow-border-hover"
            >
              Load results.json
            </button>
            <button
              type="button"
              onClick={selectCustomRole}
              aria-pressed={profile.roleId === CUSTOM_ROLE_ID}
              className={`h-9 cursor-pointer rounded-md px-3 text-xs shadow-border ${profile.roleId === CUSTOM_ROLE_ID
                ? "bg-ink font-semibold text-paper"
                : "bg-card text-ink hover:shadow-border-hover"
                }`}
            >
              Custom weights
            </button>
          </div>
        </div>

        {localError && (
          <div role="alert" className="mb-4 rounded-md border border-error/40 bg-card px-3 py-2 text-xs text-error">
            {localError}
          </div>
        )}

        {localOverlay && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent/40 bg-card px-3 py-2 text-xs"
          >
            <span className="text-ink">
              <strong>Local run active:</strong> {localOverlay.fileName} ({localOverlay.data.models.length} models across{" "}
              {localOverlay.data.benchmarks.length} tests
              {localOverlay.data.meta.recordCount ? `, ${localOverlay.data.meta.recordCount} run records` : ""}; stays
              in your browser only).
            </span>
            <button
              type="button"
              onClick={() => {
                setLocalOverlay(null);
                setLocalError(null);
              }}
              className="cursor-pointer text-accent hover:underline"
            >
              Revert to sample data
            </button>
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={roleQuery}
            onChange={(e) => setRoleQuery(e.target.value)}
            placeholder="Search occupations, tasks, or O*NET codes"
            aria-label="Search occupations"
            className={`${control} w-full sm:w-80`}
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by O*NET family">
            <button
              type="button"
              onClick={() => setFamilyFilter("all")}
              aria-pressed={familyFilter === "all"}
              className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs shadow-border ${familyFilter === "all" ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
                }`}
            >
              All ({occupations.length})
            </button>
            {families.map((f) => (
              <button
                type="button"
                key={f.name}
                onClick={() => setFamilyFilter(f.name)}
                aria-pressed={familyFilter === f.name}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs shadow-border ${familyFilter === f.name ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
                  }`}
              >
                {f.name} ({f.count})
              </button>
            ))}
          </div>
        </div>

        {visibleOccupations.length === 0 ? (
          <div className="mb-6 rounded-[10px] bg-card p-6 text-center text-sm text-quiet shadow-border">
            No occupations match &ldquo;{roleQuery}&rdquo;. Use Custom weights to build your own mix.
          </div>
        ) : (
          <div className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {visibleOccupations.map((occ) => {
              const active = profile.roleId === occ.id;
              return (
                <button
                  type="button"
                  key={occ.id}
                  onClick={() => selectRole(occ)}
                  aria-pressed={active}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs shadow-border transition-colors ${active ? "bg-ink text-paper" : "bg-card text-ink hover:shadow-border-hover"
                    }`}
                >
                  <span className="font-medium">{occ.title}</span>
                  <span className={`shrink-0 tabular-nums ${active ? "opacity-80" : "text-quiet"}`}>{occ.soc}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          <article className="flex min-w-0 flex-col rounded-[10px] bg-card p-5 shadow-border">
            {selectedRole ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-accent">
                    {selectedRole.family} · O*NET {selectedRole.soc}
                  </span>
                  <span className="text-quiet">Digital task share: {selectedRole.digitalShare}</span>
                </div>
                <h3 className="mt-2 text-lg font-semibold">{selectedRole.title}</h3>
                <p className="mt-1 text-sm text-muted">{selectedRole.summary}</p>

                <div className="mt-4 rounded-md bg-paper p-3 text-xs shadow-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="blend-role-select" className="font-semibold text-ink">
                      Blend a second role
                    </label>
                    {blendRole && (
                      <span className="tabular-nums text-accent">
                        {100 - profile.blendPct}% {selectedRole.title} + {profile.blendPct}% {blendRole.title}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <select
                      id="blend-role-select"
                      value={blendRole?.id ?? ""}
                      onChange={(e) => setSecondaryBlend(e.target.value)}
                      className="h-8 min-w-0 w-full flex-1 rounded bg-card px-2 text-xs shadow-border outline-none sm:w-auto"
                    >
                      <option value="">None (100% {selectedRole.title})</option>
                      {occupations
                        .filter((o) => o.id !== selectedRole.id)
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.title} ({o.soc})
                          </option>
                        ))}
                    </select>
                    {blendRole && (
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={10}
                          max={50}
                          step={5}
                          value={profile.blendPct}
                          onChange={(e) => updateBlendPct(Number(e.target.value))}
                          aria-label="Secondary role blend percentage"
                          className="h-1.5 w-24 cursor-pointer accent-[var(--accent)]"
                        />
                        <span className="w-9 text-right font-semibold tabular-nums text-accent">
                          {profile.blendPct}%
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <h4 className="mt-5 text-xs font-semibold text-quiet">Core AI-evaluated tasks</h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-muted">
                  {selectedRole.tasks.map((task) => (
                    <li key={task}>{task}</li>
                  ))}
                </ul>

                <div className="mt-5 border-l-2 border-warn pl-3 text-xs">
                  <div className="font-semibold text-ink">What benchmarks miss</div>
                  <p className="mt-1 text-muted">{selectedRole.blindSpots}</p>
                </div>

                <div className="mt-5 border-t border-line pt-4 text-xs">
                  <div className="text-quiet">Directory benchmarks to add to your local eval</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedRole.recommendedBenchmarks.map((recId) => {
                      const entry = directoryById.get(recId);
                      const label = entry ? entry.name : recId;
                      return (
                        <Link
                          key={recId}
                          href={`/benchmarks?q=${encodeURIComponent(label)}#directory`}
                          className="rounded bg-paper px-2 py-1 text-ink shadow-border hover:text-accent"
                        >
                          {label} →
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-accent">
                  <span>Custom weighting</span>
                  <span className="text-quiet">User-defined</span>
                </div>
                <h3 className="mt-2 text-lg font-semibold">Custom personal profile</h3>
                <p className="mt-1 text-sm text-muted">
                  Adjust the sliders on the right to weight benchmarks to your own daily tasks, or select any O*NET
                  occupation above as a starting baseline.
                </p>
                <div className="mt-5 border-l-2 border-warn pl-3 text-xs">
                  <div className="font-semibold text-ink">Note on interpretation</div>
                  <p className="mt-1 text-muted">
                    Weighted scores only reflect tested capabilities. Export a starter suite.json to add private tests
                    from your own repository or work samples.
                  </p>
                </div>
              </>
            )}
          </article>

          <section aria-label="Benchmark weights" className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">Benchmark weights</h3>
                <p className="text-xs text-muted">
                  Values normalize automatically ({totalRawWeight} raw points across{" "}
                  {activeCatalog.filter((b) => shares[b.id] > 0).length} active tests).
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {selectedRole && (
                  <button
                    type="button"
                    onClick={resetRoleWeights}
                    className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                  >
                    Reset defaults
                  </button>
                )}
                <button
                  type="button"
                  onClick={setEqualWeights}
                  className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                >
                  Equal weights
                </button>
                <button
                  type="button"
                  onClick={copyShareLink}
                  className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
                >
                  {copiedLink ? "Copied" : "Copy share link"}
                </button>
                <button
                  type="button"
                  onClick={downloadSuite}
                  className="h-8 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
                >
                  Download suite.json
                </button>
              </div>
            </div>

            {totalRawWeight === 0 && (
              <p role="alert" className="mt-3 rounded border border-warn/40 px-3 py-2 text-xs text-warn">
                All benchmark weights are zero. Raise at least one slider to compute Personal Scores.
              </p>
            )}

            <div className="mt-4 space-y-2.5">
              {activeCatalog.map((b) => {
                const raw = effectiveWeights[b.id] ?? 0;
                const pct = Math.round(shares[b.id] * 100);
                return (
                  <div
                    key={b.id}
                    className="grid grid-cols-[128px_1fr_76px] items-center gap-3 text-xs sm:grid-cols-[164px_1fr_84px]"
                  >
                    <label htmlFor={`slider-${b.id}`} className="truncate">
                      <span className={raw > 0 ? "font-medium text-ink" : "text-quiet"}>{b.short}</span>
                      <span className="ml-1.5 hidden text-[11px] text-quiet sm:inline">{b.category}</span>
                    </label>
                    <input
                      id={`slider-${b.id}`}
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={raw}
                      onChange={(e) => updateWeight(b.id, Number(e.target.value))}
                      aria-label={`${b.name} weight`}
                      className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                    />
                    <span className="text-right tabular-nums">
                      <span className={pct > 0 ? "font-semibold text-accent" : "text-quiet"}>{pct}%</span>{" "}
                      <span className="text-[11px] text-quiet">({raw})</span>
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <form onSubmit={saveCurrentProfile} className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  placeholder="Save profile name (e.g. Clinical PM)"
                  aria-label="Profile name to save"
                  className="h-8 flex-1 rounded-md bg-paper px-2.5 text-xs shadow-border outline-none focus:shadow-border-hover"
                />
                <button
                  type="submit"
                  className="h-8 cursor-pointer rounded-md bg-paper px-3 font-medium text-ink shadow-border hover:shadow-border-hover"
                >
                  Save profile
                </button>
              </form>
              {savedProfiles.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                  {savedProfiles.map((sp) => (
                    <span key={sp.id} className="inline-flex items-center rounded bg-paper shadow-border">
                      <button
                        type="button"
                        onClick={() => loadSavedProfile(sp)}
                        className="cursor-pointer px-2 py-1 text-ink hover:text-accent"
                      >
                        {sp.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSavedProfile(sp.id)}
                        aria-label={`Delete saved profile ${sp.name}`}
                        className="cursor-pointer border-l border-line px-1.5 py-1 text-quiet hover:text-error"
                      >
                        x
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </section>

      <section id="scores" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">3. Personal model scores</h2>
            <p className="text-sm text-muted">
              Ranked for <strong className="text-ink">{activeHeading}</strong>. Δ compares personal rank against the
              general Soda Score leaderboard.
              {storedSession?.priority.hasSignals && (
                <span className="ml-2 font-medium text-accent">Priority from Profile Q&amp;A active.</span>
              )}
            </p>
          </div>
          <p className="text-xs text-quiet">
            {filteredModels.length} of {activeModels.length} models shown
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
                onClick={() => updateLocalProfile({ ...profile, access: a })}
                aria-pressed={profile.access === a}
                className={`cursor-pointer rounded px-3 py-1 ${profile.access === a ? "bg-ink text-paper" : "text-muted hover:text-ink"
                  }`}
              >
                {a === "all" ? "All" : a === "open" ? "Open weights" : "Proprietary"}
              </button>
            ))}
          </div>

          <select
            value={profile.maxPrice === null ? "any" : String(profile.maxPrice)}
            onChange={(e) => {
              const v = e.target.value;
              updateLocalProfile({ ...profile, maxPrice: v === "any" ? null : Number(v) });
            }}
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
            onChange={(e) => {
              const v = e.target.value;
              updateLocalProfile({ ...profile, minContext: v === "any" ? null : Number(v) });
            }}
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
              onClick={() => updateLocalProfile({ ...profile, minContext: selectedRole.minContext })}
              className="h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-accent shadow-border hover:shadow-border-hover"
            >
              Role suggests {fmtCtx(selectedRole.minContext)}+ ctx (apply)
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAllCols((v) => !v)}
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
                        className={`px-2 py-2.5 text-center text-xs tabular-nums ${m.rankDelta > 0 ? "text-accent" : m.rankDelta < 0 ? "text-warn" : "text-quiet"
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
                            onClick={() => setExpandedId(isExpanded ? null : m.id)}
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
                            className={`font-semibold tabular-nums ${m.personalScore === bestInCols.personalScore ? "text-accent" : ""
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

      {comparison && effectiveA && effectiveB && (
        <section id="compare" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">4. Head-to-head comparison &amp; monthly cost</h2>
              <p className="text-sm text-muted">
                Inspect why one model beats another under <strong className="text-ink">{activeHeading}</strong> and what
                your monthly token spend looks like.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setCompareAId(comparePool[0]?.id ?? null);
                  setCompareBId(comparePool.find((m) => m.open && m.id !== comparePool[0]?.id)?.id ?? null);
                }}
                className="h-8 cursor-pointer rounded-md bg-card px-2.5 text-muted shadow-border hover:text-ink"
              >
                #1 vs best open
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompareAId(effectiveB.id);
                  setCompareBId(effectiveA.id);
                }}
                className="h-8 cursor-pointer rounded-md bg-card px-2.5 text-muted shadow-border hover:text-ink"
              >
                Swap A / B
              </button>
            </div>
          </div>

          <div className="mb-6 flex flex-wrap items-center gap-3">
            <div className="flex min-w-0 max-w-full items-center gap-2 text-xs">
              <label htmlFor="compare-model-a" className="shrink-0 text-quiet">
                Model A:
              </label>
              <select
                id="compare-model-a"
                value={effectiveA.id}
                onChange={(e) => setCompareAId(e.target.value)}
                className={`${control} min-w-0 max-w-full`}
              >
                {comparePool.map((m) => (
                  <option key={m.id} value={m.id}>
                    #{m.personalRank} {m.name} ({m.personalScore.toFixed(1)})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex min-w-0 max-w-full items-center gap-2 text-xs">
              <label htmlFor="compare-model-b" className="shrink-0 text-quiet">
                Model B:
              </label>
              <select
                id="compare-model-b"
                value={effectiveB.id}
                onChange={(e) => setCompareBId(e.target.value)}
                className={`${control} min-w-0 max-w-full`}
              >
                {comparePool.map((m) => (
                  <option key={m.id} value={m.id}>
                    #{m.personalRank} {m.name} ({m.personalScore.toFixed(1)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
              <div className="flex items-baseline justify-between gap-2 border-b border-line pb-3">
                <h3 className="font-semibold">Weighted score breakdown</h3>
                <span
                  className={`text-xs font-semibold tabular-nums ${comparison.scoreDiff > 0
                    ? "text-accent"
                    : comparison.scoreDiff < 0
                      ? "text-warn"
                      : "text-quiet"
                    }`}
                >
                  {comparison.scoreDiff >= 0 ? "+" : ""}
                  {comparison.scoreDiff.toFixed(2)} pts ({effectiveA.name} vs {effectiveB.name})
                </span>
              </div>

              {comparison.swings.length === 0 ? (
                <p className="mt-4 text-xs text-quiet">Raise at least one weight slider to compare test swings.</p>
              ) : (
                <div className="mt-4 space-y-2.5 text-xs">
                  {comparison.swings.map((s) => {
                    const maxAbs = Math.max(
                      ...comparison.swings.map((item) => Math.abs(item.weightedSwing)),
                      0.5,
                    );
                    const pctWidth = Math.min(100, Math.round((Math.abs(s.weightedSwing) / maxAbs) * 100));
                    return (
                      <div key={s.benchmarkId} className="grid grid-cols-[110px_1fr_72px] items-center gap-3">
                        <div>
                          <div className="font-medium text-ink">{s.short}</div>
                          <div className="text-[11px] tabular-nums text-quiet">
                            {s.scoreA !== null ? s.scoreA.toFixed(1) : "-"} vs{" "}
                            {s.scoreB !== null ? s.scoreB.toFixed(1) : "-"} ({Math.round(s.share * 100)}%)
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-track" aria-hidden>
                          <div
                            className={`h-1.5 rounded-full ${s.weightedSwing >= 0 ? "bg-accent" : "bg-warn"}`}
                            style={{ width: `${pctWidth}%` }}
                          />
                        </div>
                        <span
                          className={`text-right font-semibold tabular-nums ${s.weightedSwing > 0 ? "text-accent" : s.weightedSwing < 0 ? "text-warn" : "text-quiet"
                            }`}
                        >
                          {s.weightedSwing >= 0 ? "+" : ""}
                          {s.weightedSwing.toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <h3 className="font-semibold">Monthly API cost estimator</h3>
                <div className="flex items-center gap-1.5 text-xs">
                  {[
                    { label: "Light (2M)", v: 2 },
                    { label: "Daily (15M)", v: 15 },
                    { label: "Heavy (80M)", v: 80 },
                  ].map((preset) => (
                    <button
                      type="button"
                      key={preset.v}
                      onClick={() => setMonthlyOverride(preset.v)}
                      aria-pressed={monthlyMillions === preset.v}
                      className={`cursor-pointer rounded px-2 py-1 ${monthlyMillions === preset.v ? "bg-ink text-paper" : "bg-paper text-muted shadow-border hover:text-ink"
                        }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label htmlFor="monthly-millions-input" className="text-muted">
                  Blended monthly volume (millions of tokens, 3:1 in:out):
                </label>
                <input
                  id="monthly-millions-input"
                  type="number"
                  min={0}
                  step={1}
                  value={monthlyMillions}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    setMonthlyOverride(Number.isFinite(num) && num >= 0 ? num : 0);
                  }}
                  className="h-8 w-24 rounded bg-paper px-2 text-right tabular-nums shadow-border outline-none"
                />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                {[effectiveA, effectiveB].map((m, idx) => {
                  const monthly = estimateMonthlyCost(m.blendedPrice, monthlyMillions);
                  return (
                    <div key={`${idx}-${m.id}`} className="rounded-md bg-paper p-3 shadow-border">
                      <dt className="text-quiet">
                        Model {idx === 0 ? "A" : "B"}: <span className="font-semibold text-ink">{m.name}</span>
                      </dt>
                      <dd className="mt-2 text-lg font-semibold tabular-nums">{fmtUsd(monthly)} / mo</dd>
                      <dd className="mt-1 tabular-nums text-muted">
                        {fmtUsd(monthly * 12)} / yr · {fmtCtx(m.context)} ctx
                      </dd>
                    </div>
                  );
                })}
              </dl>

              <p className="mt-4 text-xs text-muted">
                {Math.abs(effectiveA.blendedPrice - effectiveB.blendedPrice) < 0.005
                  ? `Both models cost the same at ${monthlyMillions}M tokens per month.`
                  : (() => {
                    const costA = estimateMonthlyCost(effectiveA.blendedPrice, monthlyMillions);
                    const costB = estimateMonthlyCost(effectiveB.blendedPrice, monthlyMillions);
                    const cheaper = costA < costB ? effectiveA : effectiveB;
                    const diff = Math.abs(costA - costB);
                    return `${cheaper.name} saves ${fmtUsd(diff)}/mo (${fmtUsd(diff * 12)}/yr) at ${monthlyMillions}M tokens/mo.`;
                  })()}
              </p>
            </div>
          </div>
        </section>
      )}

      <section id="value" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-12 sm:px-6">
        <h2 className="text-xl font-semibold tracking-tight">{valueFinding(chartModels)}</h2>
        <p className="mb-4 text-sm text-muted">
          Personal Score against blended price for matching models. <span className="text-ink">Ink</span> is proprietary,{" "}
          <span className="text-accent">teal</span> is open weights.
        </p>
        <div className="rounded-[10px] bg-card p-4 shadow-border">
          <ScoreVsCost models={chartModels} scoreLabel="Personal Score" />
        </div>
      </section>

      <section id="matrix" className="mx-auto max-w-7xl scroll-mt-4 border-t border-line px-4 py-10 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">5. Top models across all 21 occupations</h2>
            <p className="text-sm text-muted">
              Overview of #1 overall, margin over #2, best open-weights model, and top value model per O*NET role.
            </p>
          </div>
          <span className="text-xs text-quiet">{filteredMatrixRows.length} roles shown</span>
        </div>

        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter occupation matrix by family">
          <button
            type="button"
            onClick={() => setMatrixFamily("all")}
            aria-pressed={matrixFamily === "all"}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs shadow-border ${matrixFamily === "all" ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
              }`}
          >
            All ({occupations.length})
          </button>
          {families.map((f) => (
            <button
              type="button"
              key={f.name}
              onClick={() => setMatrixFamily(f.name)}
              aria-pressed={matrixFamily === f.name}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs shadow-border ${matrixFamily === f.name ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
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
              {filteredMatrixRows.map((row) => {
                const isSelected = profile.roleId === row.occupation.id;
                return (
                  <tr
                    key={row.occupation.id}
                    className={`border-b border-line last:border-0 hover:bg-track ${isSelected ? "bg-track/60" : ""}`}
                  >
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => selectRole(row.occupation, true)}
                        className={`cursor-pointer text-left font-medium hover:underline ${isSelected ? "text-accent" : "text-ink"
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
                    <td className="px-2 py-2 text-right text-xs tabular-nums text-quiet">
                      +{row.margin.toFixed(1)}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {row.bestOpen ? (
                        <>
                          <span className="text-ink">{row.bestOpen.name}</span>{" "}
                          <span className="text-xs tabular-nums text-muted">
                            {row.bestOpen.personalScore.toFixed(1)}
                          </span>
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {row.bestValue ? (
                        <>
                          <span className="text-ink">{row.bestValue.name}</span>{" "}
                          <span className="text-xs tabular-nums text-muted">
                            {fmtPrice(row.bestValue.blendedPrice)}
                          </span>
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
    </>
  );
}
