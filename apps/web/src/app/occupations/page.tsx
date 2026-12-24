import type { Metadata } from "next";
import Link from "next/link";
import MoleculeBackground from "@/components/MoleculeBackground";
import OccupationScorer from "@/components/OccupationScorer";
import ThemeToggle from "@/components/ThemeToggle";
import { directory } from "@/lib/benchmarks";
import { data } from "@/lib/data";
import { getOccupationFamilies, occupations, occupationsData } from "@/lib/occupations";

export const metadata: Metadata = {
  title: "Personal AI Benchmark Scores by Occupation | Baking Soda",
  description:
    "Create personal AI model rankings weighted by O*NET occupation tasks across coding, healthcare, law, finance, writing, and support.",
};

export default function OccupationsPage() {
  const families = getOccupationFamilies(occupations);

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
            <a href="#picker" className="hover:text-ink">
              Occupations
            </a>
            <a href="#scores" className="hover:text-ink">
              Scores
            </a>
            <a href="#compare" className="hover:text-ink">
              Compare
            </a>
            <a href="#value" className="hover:text-ink">
              Cost
            </a>
            <a href="#matrix" className="hover:text-ink">
              Matrix
            </a>
            <a href="#method" className="hover:text-ink">
              Method
            </a>
            <Link href="/benchmarks" className="hover:text-ink">
              Directory
            </Link>
            <Link href="/pipeline" className="hover:text-ink">
              Pipeline
            </Link>
          </nav>
          <ThemeToggle className="ml-auto shrink-0" />
        </div>
      </header>

      {data.sample && (
        <div id="sample-banner" role="alert" className="border-b border-line">
          <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-warn sm:px-6">
            <strong>Sample data.</strong> Underlying model scores are placeholders for testing the personal weighting
            tool. Real results will replace them once the evaluation runner is finished.
          </p>
        </div>
      )}

      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
              Personal AI benchmark scores by occupation
            </h1>
            <p className="mt-4 max-w-2xl text-muted">
              Start with a voice or transcript Profile Q&amp;A to establish your user profile priority, then score
              models across O*NET roles, constraints, and private task runs.
            </p>
            <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-line">
              {[
                { k: "Step 1", v: "Voice & transcript Q&A", s: "Sets your profile priority" },
                { k: "Occupations", v: `${occupations.length} O*NET roles`, s: `${families.length} job families` },
                { k: "Scored axes", v: `${data.benchmarks.length} benchmarks`, s: "Linked to /benchmarks" },
                { k: "Weights", v: "Live & portable", s: "Share URL or suite.json" },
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

        <OccupationScorer
          models={data.models}
          benchmarks={data.benchmarks}
          occupations={occupations}
          directoryBenchmarks={directory.benchmarks}
        />

        <section id="method" className="scroll-mt-4 border-t border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <h2 className="text-xl font-semibold tracking-tight">How occupation scores are calculated</h2>
            <div className="mt-4 grid gap-6 text-sm text-muted md:grid-cols-3">
              <div>
                <h3 className="font-semibold text-ink">1. O*NET task weighting</h3>
                <p className="mt-1">
                  Each occupation preset weights benchmarks by how often daily O*NET tasks rely on code synthesis, long
                  context retrieval, factual precision, clinical safety, tool calls, or format compliance.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">2. Normalized weighted mean</h3>
                <p className="mt-1">
                  Personal Score divides the weighted sum of tested scores by the sum of active weights present for that
                  model, so moving any slider keeps scores on a 0 to 100 scale.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">3. Private local runner</h3>
                <p className="mt-1">
                  Every role brief lists what public benchmarks miss. Use <code>suite.json</code> with the open-source
                  Python runner (<code>runner/</code> in the repository, <code>docs/runner.md</code>) to score private
                  tasks and load <code>results.json</code> above without uploading any prompts.
                </p>
              </div>
            </div>
            <p className="mt-6 text-xs text-quiet">
              Occupation taxonomy: {occupationsData.taxonomy}. Profiles updated {occupationsData.updated}.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-6 text-xs text-quiet sm:px-6">
          <span className="text-ink">Baking Soda, NaCHO3.org</span>
          <Link href="/" className="hover:text-ink">
            Home
          </Link>
          <Link href="/benchmarks" className="hover:text-ink">
            Benchmarks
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
          <span className="ml-auto">Code: Apache-2.0. Data: CC BY 4.0.</span>
        </div>
      </footer>
    </>
  );
}
