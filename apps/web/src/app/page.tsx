import Leaderboard from "@/components/Leaderboard";
import ScoreVsCost from "@/components/ScoreVsCost";
import { data, rankModels } from "@/lib/data";

export default function Home() {
  const ranked = rankModels(data);
  const { benchmarks } = data;
  const leader = ranked[0];
  const bestOpen = ranked.find((m) => m.open);
  const bestValue = [...ranked].sort((a, b) => b.sodaScore / b.blendedPrice - a.sodaScore / a.blendedPrice)[0];

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <a href="#" className="flex items-center gap-2 font-semibold text-soda-900">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-soda-600 font-mono text-[11px] text-white">
              NaH
            </span>
            Baking Soda
          </a>
          <nav className="hidden sm:flex gap-5 text-sm text-slate-600">
            <a href="#leaderboard" className="hover:text-soda-700">Leaderboard</a>
            <a href="#value" className="hover:text-soda-700">Score vs Cost</a>
            <a href="#benchmarks" className="hover:text-soda-700">Benchmarks</a>
            <a href="#methodology" className="hover:text-soda-700">Methodology</a>
          </nav>
          <span className="ml-auto font-mono text-xs text-slate-400">
            NaHCO<sub>3</sub>.org
          </span>
        </div>
      </header>

      {data.sample && (
        <div id="sample-banner" role="alert" className="border-b border-amber-200 bg-amber-50 text-amber-900">
          <p className="mx-auto max-w-7xl px-4 py-2 text-sm sm:px-6">
            <strong>Sample data:</strong> the scores below are placeholders for UI development, not real evaluation
            results. Real numbers will come from the Baking Soda runner.
          </p>
        </div>
      )}

      <main className="flex-1">
        <section className="bubbles bg-gradient-to-br from-soda-900 via-soda-700 to-soda-500 text-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
            <p className="font-mono text-sm text-soda-100/80">NaHCO₃ · the AI/SI benchmark</p>
            <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
              How well do AI models actually reason?
            </h1>
            <p className="mt-4 max-w-2xl text-lg text-soda-100">
              Baking Soda puts frontier and open-weight models through the same reproducible tests in reasoning,
              knowledge, science, and coding, then publishes every score, prompt, and setting.
            </p>
            <dl className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { k: "Top model", v: leader.name, s: `${leader.sodaScore.toFixed(1)} Soda Score` },
                { k: "Best open weights", v: bestOpen?.name ?? "—", s: bestOpen ? `${bestOpen.sodaScore.toFixed(1)} Soda Score` : "" },
                { k: "Best value", v: bestValue.name, s: `$${bestValue.blendedPrice.toFixed(2)} / 1M tok` },
                { k: "Coverage", v: `${ranked.length} models`, s: `${benchmarks.length} benchmarks` },
              ].map((c) => (
                <div key={c.k} className="rounded-xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm">
                  <dt className="text-xs uppercase tracking-wide text-soda-100/80">{c.k}</dt>
                  <dd className="mt-1 text-lg font-semibold">{c.v}</dd>
                  <dd className="text-sm text-soda-100/80">{c.s}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="leaderboard" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-12 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Leaderboard</h2>
              <p className="text-sm text-slate-500">
                All models ranked by Soda Score, a weighted average across every benchmark.
              </p>
            </div>
            <p className="font-mono text-xs text-slate-400">Updated {data.updated}</p>
          </div>
          <Leaderboard models={ranked} benchmarks={benchmarks} />
        </section>

        <section id="value" className="mx-auto max-w-7xl scroll-mt-16 px-4 pb-12 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Score vs. cost</h2>
          <p className="mb-4 text-sm text-slate-500">
            Higher and further left is better.{" "}
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-soda-500" /> proprietary</span>{" "}
            <span className="ml-2 inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> open weights</span>
          </p>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <ScoreVsCost models={ranked} />
          </div>
        </section>

        <section id="benchmarks" className="scroll-mt-16 border-y border-slate-200 bg-soda-50/60">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight">The benchmarks</h2>
            <p className="mb-6 text-sm text-slate-500">What goes into the Soda Score, and how much each part counts.</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {benchmarks.map((b) => {
                const top = [...ranked].sort((a, c) => (c.scores[b.id] ?? 0) - (a.scores[b.id] ?? 0))[0];
                return (
                  <article key={b.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-soda-100 px-2 py-0.5 text-xs font-medium text-soda-700">{b.category}</span>
                      <span className="font-mono text-xs text-slate-400">weight {Math.round(b.weight * 100)}%</span>
                    </div>
                    <h3 className="mt-3 font-semibold">{b.name}</h3>
                    <p className="mt-1 flex-1 text-sm text-slate-600">{b.description}</p>
                    <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <div>Leader: <span className="font-medium text-slate-800">{top.name}</span> ({top.scores[b.id]?.toFixed(1)})</div>
                      <div className="mt-0.5">Metric: {b.metric} · Source: <span className="font-mono">{b.source}</span></div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="methodology" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-12 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Methodology</h2>
          <div className="mt-4 grid gap-6 text-sm text-slate-600 md:grid-cols-3">
            <div>
              <h3 className="font-semibold text-slate-900">Reproducible</h3>
              <p className="mt-1">Every run records the model version, a hash of the prompt template, sampling settings, the seed, the date, the cost, and the raw outputs. The harness is open source.</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Hard to game</h3>
              <p className="mt-1">The Baking Soda Reasoning set has a private split that is never published, and we check for contamination by watching for score gaps between the public and held-out questions.</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Same rules for everyone</h3>
              <p className="mt-1">Every model gets the same prompts, the same zero-shot setup (with chain-of-thought allowed) and the same scoring. Soda Score = Σ (weight × score) over the benchmarks.</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <span className="font-semibold text-slate-700">Baking Soda · NaCHO3.org</span>
          <span>Code: Apache-2.0 · Results &amp; data: CC BY 4.0</span>
          <span className="ml-auto">Third-party benchmarks keep their original licenses.</span>
        </div>
      </footer>
    </>
  );
}
