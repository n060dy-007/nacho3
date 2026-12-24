import type { Metadata } from "next";
import Link from "next/link";
import MoleculeBackground from "@/components/MoleculeBackground";
import PipelineMonitor from "@/components/PipelineMonitor";
import ThemeToggle from "@/components/ThemeToggle";
import { summarizePipeline } from "@/lib/pipeline";
import { pipelineSample } from "@/lib/pipelineData";

export const metadata: Metadata = {
  title: "Input-to-Output Model Pipeline Monitor | Baking Soda",
  description:
    "Inspect prompts, SHA-256 hashes, stage latency waterfalls, deterministic grading verdicts, and live local runner streams.",
};

export default function PipelinePage() {
  const summary = summarizePipeline(pipelineSample.records);

  return (
    <>
      <MoleculeBackground variant="subtle" />
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="shrink-0 whitespace-nowrap font-semibold">
            Baking Soda <span className="ml-1 font-normal text-quiet">NaHCO₃</span>
          </Link>
          <nav className="hidden items-center gap-5 whitespace-nowrap text-sm text-muted lg:flex">
            <a href="#flow" className="hover:text-ink">
              Flow
            </a>
            <a href="#models" className="hover:text-ink">
              Models
            </a>
            <a href="#waterfall" className="hover:text-ink">
              Waterfall
            </a>
            <a href="#inspector" className="hover:text-ink">
              Inspector
            </a>
            <Link href="/occupations" className="hover:text-ink">
              Occupations
            </Link>
            <Link href="/benchmarks" className="hover:text-ink">
              Directory
            </Link>
          </nav>
          <ThemeToggle className="ml-auto" />
        </div>
      </header>

      {pipelineSample.sample && (
        <div id="sample-banner" role="alert" className="border-b border-line">
          <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-warn sm:px-6">
            <strong>Sample trace.</strong> Bundled sample telemetry is shown below. Load a local{" "}
            <code>run_records.jsonl</code> file or connect <code>baking-soda watch</code> to inspect live model runs.
          </p>
        </div>
      )}

      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
              Input-to-output model pipeline monitor
            </h1>
            <p className="mt-4 max-w-2xl text-muted">
              Inspect every stage from hashed input prompt to inference speed, deterministic grading verdict, raw output,
              and token cost. Everything stays inside your browser.
            </p>
            <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-line">
              {[
                { k: "Stages", v: "5 stages", s: "Prompt -> Route -> Infer -> Grade -> Cost" },
                { k: "Sample trace", v: `${summary.totalRuns} runs`, s: `${summary.modelCount} models x ${summary.taskCount} tasks` },
                { k: "Inputs", v: "JSONL + Live SSE", s: "Upload file or baking-soda watch" },
                { k: "Privacy", v: "Browser-only", s: "Zero prompts leave your device" },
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

        <PipelineMonitor
          initialRecords={pipelineSample.records}
          initialIsSample={pipelineSample.sample}
          initialSuiteName={pipelineSample.suiteName}
        />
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
          <Link href="/benchmarks" className="hover:text-ink">
            Benchmarks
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
