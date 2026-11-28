"use client";

import Link from "next/link";
import type { DirectoryBenchmark } from "@/lib/benchmarks";
import {
  CUSTOM_ROLE_ID,
  type LocalResultsOverlay,
  type OccupationProfile,
  type ProfileState,
  type ScoreBenchmark,
} from "@/lib/scoring";
import { control, type SavedProfile } from "./formatters";

type Props = {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  profile: ProfileState;
  occupations: OccupationProfile[];
  visibleOccupations: OccupationProfile[];
  families: { name: string; count: number }[];
  familyFilter: string;
  onFamilyFilter: (family: string) => void;
  roleQuery: string;
  onRoleQuery: (q: string) => void;
  selectedRole: OccupationProfile | undefined;
  blendRole: OccupationProfile | undefined;
  directoryById: Map<string, DirectoryBenchmark>;
  activeCatalog: ScoreBenchmark[];
  effectiveWeights: Record<string, number>;
  shares: Record<string, number>;
  totalRawWeight: number;
  copiedLink: boolean;
  localOverlay: { fileName: string; data: LocalResultsOverlay } | null;
  localError: string | null;
  onClearLocalOverlay: () => void;
  onResultsFile: (file: File | undefined) => void;
  onSelectRole: (role: OccupationProfile) => void;
  onSelectCustomRole: () => void;
  onSetSecondaryBlend: (targetId: string) => void;
  onUpdateBlendPct: (pct: number) => void;
  onUpdateWeight: (benchmarkId: string, val: number) => void;
  onResetRoleWeights: () => void;
  onSetEqualWeights: () => void;
  onCopyShareLink: () => void;
  onDownloadSuite: () => void;
  onDownloadTasks: () => void;
  profileNameInput: string;
  onProfileNameInput: (v: string) => void;
  savedProfiles: SavedProfile[];
  onSaveProfile: (e: React.FormEvent) => void;
  onLoadSavedProfile: (saved: SavedProfile) => void;
  onDeleteSavedProfile: (id: string) => void;
};

export default function OccupationPickerSection({
  fileInputRef,
  profile,
  occupations,
  visibleOccupations,
  families,
  familyFilter,
  onFamilyFilter,
  roleQuery,
  onRoleQuery,
  selectedRole,
  blendRole,
  directoryById,
  activeCatalog,
  effectiveWeights,
  shares,
  totalRawWeight,
  copiedLink,
  localOverlay,
  localError,
  onClearLocalOverlay,
  onResultsFile,
  onSelectRole,
  onSelectCustomRole,
  onSetSecondaryBlend,
  onUpdateBlendPct,
  onUpdateWeight,
  onResetRoleWeights,
  onSetEqualWeights,
  onCopyShareLink,
  onDownloadSuite,
  onDownloadTasks,
  profileNameInput,
  onProfileNameInput,
  savedProfiles,
  onSaveProfile,
  onLoadSavedProfile,
  onDeleteSavedProfile,
}: Props) {
  return (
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
            accept=".json,.jsonl,.ndjson,application/json,text/plain"
            className="hidden"
            aria-label="Load local results.json or run_records.jsonl file"
            onChange={(e) => {
              onResultsFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 cursor-pointer rounded-md bg-card px-3 text-xs text-accent shadow-border hover:shadow-border-hover"
          >
            Load results / .jsonl
          </button>
          <Link
            href="/pipeline"
            className="inline-flex h-9 items-center rounded-md bg-card px-3 text-xs text-muted shadow-border hover:text-ink hover:shadow-border-hover"
          >
            Inspect traces →
          </Link>
          <button
            type="button"
            onClick={onSelectCustomRole}
            aria-pressed={profile.roleId === CUSTOM_ROLE_ID}
            className={`h-9 cursor-pointer rounded-md px-3 text-xs shadow-border ${
              profile.roleId === CUSTOM_ROLE_ID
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
            {localOverlay.data.meta.recordCount ? `, ${localOverlay.data.meta.recordCount} run records` : ""}; stays in
            your browser only).
          </span>
          <button type="button" onClick={onClearLocalOverlay} className="cursor-pointer text-accent hover:underline">
            Revert to sample data
          </button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={roleQuery}
          onChange={(e) => onRoleQuery(e.target.value)}
          placeholder="Search occupations, tasks, or O*NET codes"
          aria-label="Search occupations"
          className={`${control} w-full sm:w-80`}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by O*NET family">
          <button
            type="button"
            onClick={() => onFamilyFilter("all")}
            aria-pressed={familyFilter === "all"}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs shadow-border ${
              familyFilter === "all" ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
            }`}
          >
            All ({occupations.length})
          </button>
          {families.map((f) => (
            <button
              type="button"
              key={f.name}
              onClick={() => onFamilyFilter(f.name)}
              aria-pressed={familyFilter === f.name}
              className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs shadow-border ${
                familyFilter === f.name ? "bg-ink text-paper" : "bg-card text-muted hover:text-ink"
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
                onClick={() => onSelectRole(occ)}
                aria-pressed={active}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs shadow-border transition-colors ${
                  active ? "bg-ink text-paper" : "bg-card text-ink hover:shadow-border-hover"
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
                    onChange={(e) => onSetSecondaryBlend(e.target.value)}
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
                        onChange={(e) => onUpdateBlendPct(Number(e.target.value))}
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
                  onClick={onResetRoleWeights}
                  className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
                >
                  Reset defaults
                </button>
              )}
              <button
                type="button"
                onClick={onSetEqualWeights}
                className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
              >
                Equal weights
              </button>
              <button
                type="button"
                onClick={onCopyShareLink}
                className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
              >
                {copiedLink ? "Copied" : "Copy share link"}
              </button>
              <button
                type="button"
                onClick={onDownloadSuite}
                className="h-8 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
              >
                Download suite.json
              </button>
              <button
                type="button"
                onClick={onDownloadTasks}
                className="h-8 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
              >
                Download tasks.jsonl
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
                    onChange={(e) => onUpdateWeight(b.id, Number(e.target.value))}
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
            <form onSubmit={onSaveProfile} className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={profileNameInput}
                onChange={(e) => onProfileNameInput(e.target.value)}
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
                      onClick={() => onLoadSavedProfile(sp)}
                      className="cursor-pointer px-2 py-1 text-ink hover:text-accent"
                    >
                      {sp.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedProfile(sp.id)}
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
  );
}
