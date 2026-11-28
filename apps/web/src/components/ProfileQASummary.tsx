"use client";

import Link from "next/link";
import type { UserProfilePriority } from "@/lib/profileInterview";

const TIER_STYLE = {
  P1: "bg-accent text-paper font-semibold",
  P2: "bg-ink text-paper font-semibold",
  P3: "bg-paper text-muted shadow-border",
} as const;

type Props = {
  mode: "occupations" | "benchmarks";
  derivedPriority: UserProfilePriority;
  hasAddToSuite: boolean;
  copiedTranscript: boolean;
  onCommitPriority: () => void;
  onCommitAddSuite: () => void;
  onDownloadSuite: () => void;
  onDownloadTasks: () => void;
  onCopyTranscript: () => void;
  onDownloadTranscriptMd: () => void;
};

export default function ProfileQASummary({
  mode,
  derivedPriority,
  hasAddToSuite,
  copiedTranscript,
  onCommitPriority,
  onCommitAddSuite,
  onDownloadSuite,
  onDownloadTasks,
  onCopyTranscript,
  onDownloadTranscriptMd,
}: Props) {
  return (
    <aside aria-label="Derived User Profile Priority" className="min-w-0 rounded-[10px] bg-card p-5 shadow-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h3 className="font-semibold">User profile priority</h3>
          <p className="text-xs text-muted">
            {derivedPriority.hasSignals
              ? derivedPriority.blendRoleTitle
                ? `${100 - derivedPriority.blendPct}% ${derivedPriority.primaryRoleTitle} + ${derivedPriority.blendPct}% ${derivedPriority.blendRoleTitle}`
                : `Matched role: ${derivedPriority.primaryRoleTitle}`
              : "Waiting for your voice or text answers"}
          </p>
        </div>
        {derivedPriority.hasSignals && (
          <span className="text-xs font-semibold text-accent">{derivedPriority.priorities.length} priority axes</span>
        )}
      </div>

      {!derivedPriority.hasSignals ? (
        <div className="mt-4 space-y-3 text-xs text-muted">
          <p>
            Speak or type into the Profile Q&amp;A, paste a `.vtt`/`.txt` transcript, or pick one of the sample roles
            above to compute your personal benchmark priority stack.
          </p>
          <p>
            Once set, your profile priority automatically organizes benchmarks in both{" "}
            <Link href="/benchmarks" className="text-accent hover:underline">
              /benchmarks
            </Link>{" "}
            and{" "}
            <Link href="/occupations" className="text-accent hover:underline">
              /occupations
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="mt-4">
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded bg-paper px-2 py-0.5 text-ink shadow-border">
              Access: {derivedPriority.constraints.access}
            </span>
            {derivedPriority.constraints.minContext && (
              <span className="rounded bg-paper px-2 py-0.5 text-ink shadow-border">
                Context &gt;= {derivedPriority.constraints.minContext >= 1_000_000 ? "1M" : "200K"}
              </span>
            )}
            <span className="rounded bg-paper px-2 py-0.5 text-ink shadow-border">
              Cost: {derivedPriority.constraints.costPriority}
              {derivedPriority.constraints.maxPrice !== null ? ` <= $${derivedPriority.constraints.maxPrice}/1M` : ""}
            </span>
          </div>

          <ul className="mt-4 space-y-2.5 text-xs">
            {derivedPriority.priorities.slice(0, 6).map((item) => (
              <li key={item.benchmarkId} className="rounded-md bg-paper px-3 py-2 shadow-border">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] ${TIER_STYLE[item.tier]}`}>{item.tier}</span>
                    <span className="font-semibold text-ink">{item.name}</span>
                  </div>
                  <span className="font-semibold tabular-nums text-accent">{item.sharePct}%</span>
                </div>
                {item.evidence.length > 0 && (
                  <p className="mt-1 text-[11px] text-muted">
                    From transcript: &ldquo;{item.evidence.join('", "')}&rdquo;
                  </p>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {mode === "occupations" ? (
              <button
                type="button"
                onClick={onCommitPriority}
                className="h-9 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
              >
                Apply priority to model scores
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onCommitPriority}
                  className="h-9 cursor-pointer rounded-md bg-accent px-3 font-semibold text-paper hover:opacity-90"
                >
                  Organize directory by priority
                </button>
                {hasAddToSuite && (
                  <button
                    type="button"
                    onClick={onCommitAddSuite}
                    className="h-9 cursor-pointer rounded-md bg-paper px-3 font-medium text-ink shadow-border hover:shadow-border-hover"
                  >
                    Load priorities into suite.json
                  </button>
                )}
                <Link
                  href="/occupations"
                  onClick={onCommitPriority}
                  className="inline-flex h-9 items-center rounded-md bg-paper px-3 text-accent shadow-border hover:shadow-border-hover"
                >
                  Score models for this priority →
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={onDownloadSuite}
              className="h-9 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
            >
              Download suite.json
            </button>
            <button
              type="button"
              onClick={onDownloadTasks}
              className="h-9 cursor-pointer rounded-md bg-paper px-2.5 text-ink shadow-border hover:shadow-border-hover"
            >
              Download tasks.jsonl
            </button>
            <button
              type="button"
              onClick={onCopyTranscript}
              className="h-9 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
            >
              {copiedTranscript ? "Copied transcript" : "Copy transcript"}
            </button>
            <button
              type="button"
              onClick={onDownloadTranscriptMd}
              className="h-9 cursor-pointer rounded-md bg-paper px-2.5 text-muted shadow-border hover:text-ink"
            >
              Download .md
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
