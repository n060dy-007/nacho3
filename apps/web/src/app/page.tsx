import Link from "next/link";
import BakingSodaMeme from "@/components/BakingSodaMeme";
import Leaderboard from "@/components/Leaderboard";
import MoleculeBackground from "@/components/MoleculeBackground";
import ScoreVsCost, { valueFinding } from "@/components/ScoreVsCost";
import ThemeToggle from "@/components/ThemeToggle";
import { data, rankModels } from "@/lib/data";
import { occupations } from "@/lib/occupations";

export default function Home() {
  const ranked = rankModels(data);
  const { benchmarks } = data;
  const leader = ranked[0];
  const bestOpen = ranked.find((m) => m.open);
  const bestValue = [...ranked].sort((a, b) => b.sodaScore / b.blendedPrice - a.sodaScore / a.blendedPrice)[0];
  const weights = benchmarks.map((b) => `${b.name} ${Math.round(b.weight * 100)}%`).join(", ");

  return (
    <>
      <MoleculeBackground variant="subtle" />
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <a href="#" className="shrink-0 whitespace-nowrap font-semibold">
            Baking Soda <span className="ml-1 font-normal text-quiet">NaHCO₃</span>
          </a>
          <nav className="hidden items-center gap-5 whitespace-nowrap text-sm text-muted lg:flex">
            <a href="#leaderboard" className="hover:text-ink">Leaderboard</a>
            <a href="#value" className="hover:text-ink">Cost</a>
            <a href="#benchmarks" className="hover:text-ink">Benchmarks</a>
            <a href="#methodology" className="hover:text-ink">Scoring</a>
            <Link href="/occupations" className="hover:text-ink">Occupations</Link>
            <Link href="/benchmarks" className="hover:text-ink">Directory</Link>
            <Link href="/pipeline" className="hover:text-ink">Pipeline</Link>
          </nav>
          <ThemeToggle className="ml-auto" />
        </div>
      </header>

      {data.sample && (
        <div id="sample-banner" role="alert" className="border-b border-line">
          <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-warn sm:px-6">
            <strong>Sample data.</strong> These scores are placeholders. Real results will replace them once the
            evaluation runner is finished.
          </p>
        </div>
      )}

      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">Benchmark scores for AI models</h1>
            <p className="mt-4 max-w-2xl text-muted">
              Every model takes the same {benchmarks.length} tests. Each score is published with the prompt and
              settings that produced it.
            </p>
            <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-line">
              {[
                { k: "Top model", v: leader.name, s: `Soda Score ${leader.sodaScore.toFixed(1)}` },
                { k: "Best open-weights model", v: bestOpen?.name ?? "None yet", s: bestOpen ? `Soda Score ${bestOpen.sodaScore.toFixed(1)}` : "" },
                { k: "Best score per dollar", v: bestValue.name, s: `$${bestValue.blendedPrice.toFixed(2)} per 1M tokens` },
                { k: "Coverage", v: `${ranked.length} models`, s: `${benchmarks.length} benchmarks` },
              ].map((c) => (
                <div key={c.k} className="py-4 sm:px-5 sm:first:pl-0">
                  <dt className="text-xs text-quiet">{c.k}</dt>
                  <dd className="mt-1 font-semibold">{c.v}</dd>
                  <dd className="text-xs text-muted">{c.s}</dd>
                </div>
              ))}
            </dl>
            <BakingSodaMeme className="mt-8 max-w-2xl" />
          </div>
        </section>

        <section id="leaderboard" className="mx-auto max-w-7xl scroll-mt-4 px-4 py-12 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Leaderboard</h2>
              <p className="text-sm text-muted">Ranked by Soda Score, the weighted average of all benchmarks.</p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <Link href="/occupations" className="text-accent hover:underline">
                Personalize by occupation →
              </Link>
              <span className="text-quiet">Updated {data.updated}</span>
            </div>
          </div>
          <Leaderboard models={ranked} benchmarks={benchmarks} occupations={occupations} />
        </section>

        <section id="value" className="mx-auto max-w-7xl scroll-mt-4 px-4 pb-12 sm:px-6">
          <h2 className="text-xl font-semibold tracking-tight">{valueFinding(ranked)}</h2>
          <p className="mb-4 text-sm text-muted">
            Soda Score against blended price. <span className="text-ink">Ink</span> is proprietary,{" "}
            <span className="text-accent">teal</span> is open weights.
          </p>
          <div className="rounded-[10px] bg-card p-4 shadow-border">
            <ScoreVsCost models={ranked} />
          </div>
        </section>

        <section id="benchmarks" className="scroll-mt-4 border-y border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold tracking-tight">Benchmarks</h2>
              <Link href="/benchmarks" className="text-sm text-accent hover:underline">
                Browse all 62 benchmarks &amp; history →
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {benchmarks.map((b) => {
                const top = [...ranked].sort((a, c) => (c.scores[b.id] ?? 0) - (a.scores[b.id] ?? 0))[0];
                return (
                  <article key={b.id} className="flex flex-col rounded-[10px] bg-card p-5 shadow-border">
                    <div className="flex items-center justify-between text-xs text-quiet">
                      <span>{b.category}</span>
                      <span>{Math.round(b.weight * 100)}% of score</span>
                    </div>
                    <h3 className="mt-2 font-semibold">{b.name}</h3>
                    <p className="mt-1 flex-1 text-sm text-muted">{b.description}</p>
                    <div className="mt-4 border-t border-line pt-3 text-xs text-muted">
                      <div>Leader: <span className="text-ink">{top.name}</span> ({top.scores[b.id]?.toFixed(1)})</div>
                      <div className="mt-0.5">Metric: {b.metric}. Source: {b.source}</div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="methodology" className="mx-auto max-w-7xl scroll-mt-4 px-4 py-12 sm:px-6">
          <h2 className="text-xl font-semibold tracking-tight">How scoring works</h2>
          <div className="mt-4 grid gap-6 text-sm text-muted md:grid-cols-3">
            <div>
              <h3 className="font-semibold text-ink">Soda Score</h3>
              <p className="mt-1">A weighted mean of the benchmark scores: {weights}.</p>
            </div>
            <div>
              <h3 className="font-semibold text-ink">Run records</h3>
              <p className="mt-1">
                Every local runner execution writes <code>run_records.jsonl</code> with model version, prompt SHA-256
                hash, sampling settings, seed, latency splits, cost, and raw outputs, viewable in{" "}
                <Link href="/pipeline" className="text-accent hover:underline">
                  /pipeline
                </Link>
                .
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-ink">Contamination check (planned)</h3>
              <p className="mt-1">
                Part of the Baking Soda Reasoning set will stay private. A model that does much better on the public
                questions than on the private ones gets flagged.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-6 text-xs text-quiet sm:px-6">
          <span className="text-ink">Baking Soda, NaCHO3.org</span>
          <Link href="/status" className="hover:text-ink">
            Status
          </Link>
          <a
            href="https://github.com/n060dy-007/nacho3"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-ink"
          >
            GitHub
          </a>
          <span>Code: Apache-2.0. Results and data: CC BY 4.0.</span>
          <span className="ml-auto">Third-party benchmarks keep their original licenses.</span>
        </div>
      </footer>
    </>
  );
}
