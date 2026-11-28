"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import ProfileQA from "@/components/ProfileQA";
import ScoreVsCost, { valueFinding } from "@/components/ScoreVsCost";
import ModelComparePanel from "@/components/occupations/ModelComparePanel";
import OccupationMatrix from "@/components/occupations/OccupationMatrix";
import OccupationPickerSection from "@/components/occupations/OccupationPickerSection";
import PersonalScoresSection from "@/components/occupations/PersonalScoresSection";
import type { SavedProfile, Sort, SortKey } from "@/components/occupations/formatters";
import type { DirectoryBenchmark } from "@/lib/benchmarks";
import type { Benchmark, Model, RankedModel } from "@/lib/data";
import { getOccupationFamilies } from "@/lib/occupations";
import { parseRunRecordsJsonl } from "@/lib/pipeline";
import { buildCustomTasksJsonl, downloadTextFile, pipelineRecordsToResultsOverlay } from "@/lib/suiteTasks";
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
  filterPersonalModels,
  normalizeWeights,
  parseLocalResultsJson,
  roleWeightsMap,
  scoreModelsForWeights,
  type LocalResultsOverlay,
  type OccupationProfile,
  type PersonalRankedModel,
  type ProfileState,
} from "@/lib/scoring";

const URL_EVENT = "nacho3-occupation-url";
const PROFILES_KEY = "nacho3-saved-profiles";
const PROFILES_EVENT = "nacho3-profiles-change";
const ASCENDING_FIRST = new Set<SortKey>(["name", "rank", "blendedPrice"]);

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

function isSavedProfile(raw: unknown): raw is SavedProfile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.name === "string" && typeof r.roleId === "string";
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
      if (typeof profile.weights[b.id] === "number") out[b.id] = profile.weights[b.id];
      else if (localOverlay && b.weight > 0) out[b.id] = Math.round(b.weight * 100);
      else out[b.id] = 0;
    }
    return out;
  }, [activeCatalog, profile.weights, localOverlay]);

  const savedProfiles = useMemo<SavedProfile[]>(() => {
    try {
      const parsed: unknown = JSON.parse(savedProfilesRaw);
      return Array.isArray(parsed) ? parsed.filter(isSavedProfile) : [];
    } catch {
      return [];
    }
  }, [savedProfilesRaw]);

  const families = useMemo(() => getOccupationFamilies(occupations), [occupations]);
  const directoryById = useMemo(
    () => new Map(directoryBenchmarks.map((b) => [b.id, b])),
    [directoryBenchmarks],
  );
  const selectedRole = useMemo(() => occupations.find((o) => o.id === profile.roleId), [occupations, profile.roleId]);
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

  async function copyShareLink() {
    const toEncode: ProfileState = { ...profile, weights: effectiveWeights };
    const nextSearch = encodeProfileParams(toEncode, occupations, activeCatalog);
    commitUrlProfile(toEncode);
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}${nextSearch}`);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts.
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
    downloadTextFile(`${selectedRole ? selectedRole.id : "custom"}-suite.json`, suiteText, "application/json");
  }

  function saveCurrentProfile(e: React.FormEvent) {
    e.preventDefault();
    const defaultName = selectedRole
      ? blendRole && profile.blendPct > 0
        ? `${selectedRole.title} + ${blendRole.title}`
        : selectedRole.title
      : "Custom mix";
    const nextEntry: SavedProfile = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: profileNameInput.trim() || defaultName,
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

  async function handleResultsFile(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseLocalResultsJson(text, benchmarks);
      if (res.ok) {
        setLocalError(null);
        setLocalOverlay({ fileName: file.name, data: res.data });
        setCompareAId(null);
        setCompareBId(null);
        return;
      }
      const traceRes = parseRunRecordsJsonl(text);
      if (traceRes.ok) {
        const { overlay } = pipelineRecordsToResultsOverlay(traceRes.records, benchmarks, file.name);
        setLocalError(null);
        setLocalOverlay({ fileName: `${file.name} (from traces)`, data: overlay });
        setCompareAId(null);
        setCompareBId(null);
        return;
      }
      setLocalError(res.error);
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
    () => filterPersonalModels(rankedAll, { access: profile.access, maxPrice: profile.maxPrice, minContext: profile.minContext }),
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
    const weighted = activeCatalog.filter((b) => shares[b.id] > 0).sort((a, b) => shares[b.id] - shares[a.id]);
    if (showAllCols) return activeCatalog;
    return weighted.length > 0 ? weighted : activeCatalog.slice(0, 5);
  }, [activeCatalog, shares, showAllCols]);

  const bestInCols = useMemo(() => {
    const pool = filteredModels.length > 0 ? filteredModels : rankedAll;
    const out: Record<string, number> = { personalScore: pool.length > 0 ? Math.max(...pool.map((m) => m.personalScore)) : 0 };
    for (const b of activeBenchmarks) out[b.id] = pool.length > 0 ? Math.max(...pool.map((m) => m.scores[b.id] ?? 0)) : 0;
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
    return (
      comparePool.find((m) => m.id === compareBId && m.id !== effectiveA.id) ??
      comparePool.find((m) => m.open && m.id !== effectiveA.id) ??
      comparePool.find((m) => m.id !== effectiveA.id) ??
      effectiveA
    );
  }, [comparePool, compareBId, effectiveA]);

  const comparison = useMemo(
    () => (effectiveA && effectiveB ? compareModelsForWeights(effectiveA, effectiveB, activeCatalog, effectiveWeights) : null),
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
    () => filteredModels.map((m) => ({ ...m, rank: m.personalRank, sodaScore: m.personalScore })),
    [filteredModels],
  );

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

      <OccupationPickerSection
        fileInputRef={fileInputRef}
        profile={profile}
        occupations={occupations}
        visibleOccupations={visibleOccupations}
        families={families}
        familyFilter={familyFilter}
        onFamilyFilter={setFamilyFilter}
        roleQuery={roleQuery}
        onRoleQuery={setRoleQuery}
        selectedRole={selectedRole}
        blendRole={blendRole}
        directoryById={directoryById}
        activeCatalog={activeCatalog}
        effectiveWeights={effectiveWeights}
        shares={shares}
        totalRawWeight={totalRawWeight}
        copiedLink={copiedLink}
        localOverlay={localOverlay}
        localError={localError}
        onClearLocalOverlay={() => {
          setLocalOverlay(null);
          setLocalError(null);
        }}
        onResultsFile={(f) => void handleResultsFile(f)}
        onSelectRole={(role) => selectRole(role)}
        onSelectCustomRole={() =>
          commitUrlProfile({ ...profile, roleId: CUSTOM_ROLE_ID, blendRoleId: null, blendPct: 0, weights: effectiveWeights })
        }
        onSetSecondaryBlend={setSecondaryBlend}
        onUpdateBlendPct={(pct) => {
          if (!selectedRole || !blendRole) return;
          const clamped = Math.max(5, Math.min(50, Math.round(pct)));
          updateLocalProfile({
            ...profile,
            blendPct: clamped,
            weights: blendOccupationWeights(selectedRole, blendRole, clamped, activeCatalog),
          });
        }}
        onUpdateWeight={(benchmarkId, val) => {
          const clamped = Number.isFinite(val) ? Math.max(0, Math.min(100, Math.round(val))) : 0;
          updateLocalProfile({ ...profile, weights: { ...effectiveWeights, [benchmarkId]: clamped } });
        }}
        onResetRoleWeights={() =>
          selectedRole &&
          commitUrlProfile({ ...profile, blendRoleId: null, blendPct: 0, weights: roleWeightsMap(selectedRole, activeCatalog) })
        }
        onSetEqualWeights={() => {
          const equal: Record<string, number> = {};
          for (const b of activeCatalog) equal[b.id] = 10;
          updateLocalProfile({ ...profile, blendRoleId: null, blendPct: 0, weights: equal });
        }}
        onCopyShareLink={() => void copyShareLink()}
        onDownloadSuite={downloadSuite}
        onDownloadTasks={() => {
          const jsonl = buildCustomTasksJsonl({
            roleId: selectedRole ? selectedRole.id : "custom",
            roleTitle: selectedRole?.title ?? "Custom profile",
            topBenchmarkId: activeBenchmarks[0]?.id ?? "custom_eval",
            failureHint: storedSession?.answers.failure ?? "",
            includeDeslop: true,
          });
          downloadTextFile(`${selectedRole ? selectedRole.id : "custom"}-tasks.jsonl`, jsonl, "application/x-ndjson");
        }}
        profileNameInput={profileNameInput}
        onProfileNameInput={setProfileNameInput}
        savedProfiles={savedProfiles}
        onSaveProfile={saveCurrentProfile}
        onLoadSavedProfile={(saved) =>
          commitUrlProfile({
            roleId: saved.roleId,
            blendRoleId: saved.blendRoleId,
            blendPct: saved.blendPct,
            weights: { ...saved.weights },
            access: saved.access,
            maxPrice: saved.maxPrice,
            minContext: saved.minContext,
          })
        }
        onDeleteSavedProfile={(id) => persistSavedProfiles(savedProfiles.filter((p) => p.id !== id))}
      />

      <PersonalScoresSection
        activeHeading={activeHeading}
        hasQaPriority={Boolean(storedSession?.priority.hasSignals)}
        selectedRole={selectedRole}
        activeModelsCount={activeModels.length}
        filteredModels={filteredModels}
        sortedModels={sortedModels}
        activeCatalog={activeCatalog}
        activeBenchmarks={activeBenchmarks}
        shares={shares}
        bestInCols={bestInCols}
        topPick={topPick}
        bestOpen={bestOpen}
        bestValue={bestValue}
        profile={profile}
        showAllCols={showAllCols}
        expandedId={expandedId}
        sort={sort}
        onToggleSort={(key) =>
          setSort((s) =>
            s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: ASCENDING_FIRST.has(key) ? 1 : -1 },
          )
        }
        onToggleExpand={setExpandedId}
        onToggleShowAllCols={() => setShowAllCols((v) => !v)}
        onUpdateAccess={(access) => updateLocalProfile({ ...profile, access })}
        onUpdateMaxPrice={(maxPrice) => updateLocalProfile({ ...profile, maxPrice })}
        onUpdateMinContext={(minContext) => updateLocalProfile({ ...profile, minContext })}
      />

      {comparison && effectiveA && effectiveB && (
        <ModelComparePanel
          activeHeading={activeHeading}
          comparePool={comparePool}
          effectiveA={effectiveA}
          effectiveB={effectiveB}
          comparison={comparison}
          monthlyMillions={monthlyMillions}
          onSelectA={setCompareAId}
          onSelectB={setCompareBId}
          onPresetBestOpen={() => {
            setCompareAId(comparePool[0]?.id ?? null);
            setCompareBId(comparePool.find((m) => m.open && m.id !== comparePool[0]?.id)?.id ?? null);
          }}
          onSwap={() => {
            setCompareAId(effectiveB.id);
            setCompareBId(effectiveA.id);
          }}
          onChangeMonthly={setMonthlyOverride}
        />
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

      <OccupationMatrix
        occupationsCount={occupations.length}
        families={families}
        matrixFamily={matrixFamily}
        onSelectFamily={setMatrixFamily}
        rows={filteredMatrixRows}
        selectedRoleId={profile.roleId}
        onSelectRole={(role) => selectRole(role, true)}
      />
    </>
  );
}
