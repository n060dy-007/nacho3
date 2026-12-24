import type { Metadata } from "next";
import Link from "next/link";
import BenchmarkDirectory from "@/components/BenchmarkDirectory";
import MoleculeBackground from "@/components/MoleculeBackground";
import ThemeToggle from "@/components/ThemeToggle";
import { directory, getDomains } from "@/lib/benchmarks";
import { data } from "@/lib/data";
import { occupations } from "@/lib/occupations";

export const metadata: Metadata = {
  title: "Directory of Benchmarks: Profile Q&A, Priorities, History & Catalog | Baking Soda",
  description:
    "Start with a voice & transcript Profile Q&A to prioritize benchmarks for your work, then explore 62 standards, definitions, and benchmark history.",
};

function BenchMarkDiagram() {
  return (
    <figure className="rounded-[10px] bg-card p-5 shadow-border">
      <svg
        viewBox="0 0 260 190"
        className="mx-auto h-auto w-full max-w-[260px]"
        role="img"
        aria-label="Diagram of an Ordnance Survey chiseled bench mark supporting a leveling rod on a stone wall"
      >
        {/* Stone wall outline */}
        <rect x="14" y="18" width="142" height="154" rx="4" fill="none" stroke="currentColor" strokeOpacity="0.22" />
        {/* Horizontal chiseled bench slot */}
        <line x1="46" y1="68" x2="124" y2="68" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        {/* Broad arrow below the horizontal mark */}
        <line x1="85" y1="78" x2="85" y2="126" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <polyline
          points="66,98 85,78 104,98"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Angle-iron bench bracket resting in the horizontal slot */}
        <polyline
          points="124,68 158,68 158,84"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Leveling rod resting on the bracket */}
        <rect x="164" y="20" width="16" height="48" fill="none" stroke="var(--accent)" strokeWidth="1.5" />
        <line x1="164" y1="32" x2="174" y2="32" stroke="var(--accent)" strokeWidth="1.2" />
        <line x1="164" y1="44" x2="180" y2="44" stroke="var(--accent)" strokeWidth="1.2" />
        <line x1="164" y1="56" x2="174" y2="56" stroke="var(--accent)" strokeWidth="1.2" />

        {/* Labels */}
        <text x="190" y="38" fill="var(--accent)" fontSize="9.5">
          Leveling rod
        </text>
        <text x="190" y="71" fill="var(--accent)" fontSize="9.5">
          Angle-iron
        </text>
        <text x="190" y="83" fill="var(--accent)" fontSize="9.5">
          &ldquo;bench&rdquo;
        </text>
        <text x="26" y="54" fill="var(--muted)" fontSize="9.5">
          Chiseled cut
        </text>
        <text x="26" y="148" fill="var(--muted)" fontSize="9.5">
          Broad arrow
        </text>
      </svg>
      <figcaption className="mt-3 text-xs text-muted">
        An 1840s Ordnance Survey bench mark: a horizontal stone cut holds an iron bracket (&ldquo;bench&rdquo;) at a
        known elevation above sea level.
      </figcaption>
    </figure>
  );
}

export default function BenchmarksPage() {
  const domains = getDomains(directory.benchmarks);

  return (
    <>
      <MoleculeBackground variant="subtle" />
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6 xl:gap-6">
          <Link href="/" className="shrink-0 whitespace-nowrap font-semibold">
            Baking Soda <span className="ml-1 font-normal text-quiet">NaHCO₃</span>
          </Link>
          <nav className="hidden items-center gap-3.5 whitespace-nowrap text-[13px] text-muted lg:flex xl:gap-5 xl:text-sm">
            <a href="#profile-qa" className="hover:text-ink">
              Profile Q&amp;A
            </a>
            <a href="#directory" className="hover:text-ink">
              Directory
            </a>
            <a href="#definition" className="hover:text-ink">
              Definition
            </a>
            <a href="#history" className="hover:text-ink">
              History
            </a>
            <a href="#harnesses" className="hover:text-ink">
              Harnesses
            </a>
            <Link href="/occupations" className="hover:text-ink">
              Occupations
            </Link>
            <Link href="/pipeline" className="hover:text-ink">
              Pipeline
            </Link>
          </nav>
          <ThemeToggle className="ml-auto" />
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">A directory of benchmarks</h1>
            <p className="mt-4 max-w-2xl text-muted">
              Start with a voice &amp; transcript Profile Q&amp;A to rank the benchmarks that fit your work, then inspect{" "}
              {directory.benchmarks.length} reference standards across {domains.length} domains and their history back
              to 1838.
            </p>
            <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-line">
              {[
                { k: "Step 1", v: "Profile Q&A", s: "Voice & transcript priority" },
                { k: "Catalog", v: `${directory.benchmarks.length} benchmarks`, s: `${domains.length} domains` },
                { k: "Timeline", v: "1838 to 2026", s: `${directory.eras.length} historical eras` },
                { k: "AI runners", v: `${directory.harnesses.length} open harnesses`, s: "MIT & Apache-2.0" },
              ].map((c) => (
                <div key={c.k} className="py-4 sm:px-5 sm:first:pl-0">
                  <dt className="text-xs text-quiet">{c.k}</dt>
                  <dd className="mt-1 font-semibold">{c.v}</dd>
                  <dd className="text-xs text-muted">{c.s}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <BenchmarkDirectory
          benchmarks={directory.benchmarks}
          occupations={occupations}
          scoredBenchmarks={data.benchmarks}
          updated={directory.updated}
        />

        <section id="definition" className="scroll-mt-4 border-t border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <div className="grid gap-8 lg:grid-cols-[1fr_280px] lg:items-start">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">What is a benchmark?</h2>
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  A <strong className="text-ink">benchmark</strong> is a fixed, repeatable point of reference used to
                  measure performance, quality, or change on fair terms. A useful benchmark holds the task, rules, and
                  scoring steady so different people, machines, or versions can be compared without moving the
                  goalposts.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  The word started literally in stone. Around 1838, British Ordnance Survey teams began chiseling a
                  horizontal groove above a downward broad arrow into stone walls and bridge abutments. Surveyors wedged
                  an angle-iron bracket, called a <strong className="text-ink">bench</strong>, into that horizontal{" "}
                  <strong className="text-ink">mark</strong> so a leveling rod could sit at the exact same height
                  relative to mean sea level on every return visit. By the 1880s the term had broadened to mean any
                  trusted baseline, and in 1979 Xerox turned competitive teardown and logistics analysis into corporate
                  benchmarking, later codified by Robert Camp in 1989.
                </p>

                <div className="mt-8 grid gap-4 border-t border-line pt-6 sm:grid-cols-3">
                  <div>
                    <h3 className="text-sm font-semibold">Goodhart&apos;s Law</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      When a measure becomes a target, it stops being a good measure. Teams tune directly for the score
                      instead of the capability it stands for.
                    </p>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">Gaming &amp; contamination</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      From C compilers optimizing away Dhrystone loops in the 1980s to LLMs memorizing web-crawled exam
                      sheets today, public tests leak fast.
                    </p>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">Saturation &amp; personal evals</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Once top models cluster above 90%, public leaderboards lose signal. Teams need private,
                      task-specific personal suites alongside public baselines.
                    </p>
                  </div>
                </div>
              </div>

              <BenchMarkDiagram />
            </div>
          </div>
        </section>

        <section id="history" className="scroll-mt-4 border-y border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <h2 className="text-xl font-semibold tracking-tight">A brief history (1838 to 2026)</h2>
            <p className="mt-1 text-sm text-muted">
              How reference points moved from brass and stone into financial markets, silicon, and AI agents.
            </p>
            <ol className="mt-8 space-y-6">
              {directory.eras.map((era) => (
                <li
                  key={era.id}
                  className="grid gap-3 border-t border-line pt-5 md:grid-cols-[140px_1fr] md:gap-8"
                >
                  <div className="text-xs font-semibold text-accent">{era.years}</div>
                  <div>
                    <h3 className="font-semibold">{era.title}</h3>
                    <p className="mt-1 text-sm text-muted">{era.summary}</p>
                    <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted">
                      {era.milestones.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="harnesses" className="scroll-mt-4 border-t border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <h2 className="text-xl font-semibold tracking-tight">Open-source AI evaluation harnesses</h2>
            <p className="mt-1 text-sm text-muted">
              Software frameworks used to run standard and custom AI benchmark suites reproducibly.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {directory.harnesses.map((h) => (
                <article key={h.id} className="flex flex-col rounded-[10px] bg-card p-5 shadow-border">
                  <div className="flex items-center justify-between text-xs text-quiet">
                    <span>{h.maintainer}</span>
                    <span>{h.license}</span>
                  </div>
                  <h3 className="mt-2 font-semibold">
                    <a href={h.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
                      {h.name} <span className="text-quiet">↗</span>
                    </a>
                  </h3>
                  <p className="mt-2 flex-1 text-sm text-muted">{h.focus}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-6 text-xs text-quiet sm:px-6">
          <span className="text-ink">Baking Soda, NaCHO3.org</span>
          <Link href="/" className="hover:text-ink">
            Home
          </Link>
          <Link href="/occupations" className="hover:text-ink">
            Occupations
          </Link>
          <Link href="/pipeline" className="hover:text-ink">
            Pipeline
          </Link>
          <Link href="/status" className="hover:text-ink">
            Status
          </Link>
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <a
            href="https://github.com/n060dy-007/nacho3"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-ink"
          >
            GitHub
          </a>
          <span className="ml-auto">Code: Apache-2.0. Directory data: CC BY 4.0.</span>
        </div>
      </footer>
    </>
  );
}
