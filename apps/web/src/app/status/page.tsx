import type { Metadata } from "next";
import Link from "next/link";
import BenchmarkStatusClient from "@/components/BenchmarkStatusClient";
import MoleculeBackground from "@/components/MoleculeBackground";
import ThemeToggle from "@/components/ThemeToggle";
import { monitorManifest } from "@/lib/manifest";

export const metadata: Metadata = {
  title: "Benchmark Status & Integrity Monitor | Baking Soda",
  description:
    "Live Cloudflare edge health, 6-hour cron check history, SHA-256 dataset manifest hashes, and deterministic grader inventory for Baking Soda.",
};

export default function StatusPage() {
  return (
    <>
      <MoleculeBackground variant="subtle" />
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="shrink-0 whitespace-nowrap font-semibold">
            Baking Soda <span className="ml-1 font-normal text-quiet">NaHCO₃</span>
          </Link>
          <nav className="hidden items-center gap-5 whitespace-nowrap text-sm text-muted lg:flex">
            <Link href="/" className="hover:text-ink">
              Home
            </Link>
            <Link href="/occupations" className="hover:text-ink">
              Occupations
            </Link>
            <Link href="/benchmarks" className="hover:text-ink">
              Directory
            </Link>
            <Link href="/pipeline" className="hover:text-ink">
              Pipeline
            </Link>
            <span className="text-ink">Status</span>
          </nav>
          <ThemeToggle className="ml-auto shrink-0" />
        </div>
      </header>

      {monitorManifest.sample && (
        <div id="sample-banner" role="alert" className="border-b border-line">
          <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-warn sm:px-6">
            <strong>Sample dataset active.</strong> Infrastructure checks run live on Cloudflare, while leaderboard
            scores remain sample placeholders until verified evaluation runs publish.
          </p>
        </div>
      )}

      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
              Benchmark status &amp; integrity monitor
            </h1>
            <p className="mt-4 max-w-2xl text-muted">
              Open benchmarks need verifiable monitoring. This page reports live Cloudflare Worker health, D1 check
              history, and SHA-256 hashes covering every dataset powering Baking Soda.
            </p>
            <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-line">
              {[
                { k: "Runtime", v: "Cloudflare Workers", s: "D1 + Flagship + Logs/Traces" },
                { k: "Schedule", v: "Every 6 hours", s: "Cron 0 */6 * * * (90d kept)" },
                {
                  k: "Datasets",
                  v: `${monitorManifest.counts.benchmarks} benchmarks`,
                  s: `${monitorManifest.counts.occupations} O*NET roles · ${monitorManifest.counts.models} models`,
                },
                {
                  k: "Graders",
                  v: `${monitorManifest.counts.graders} deterministic`,
                  s: "CI-verified parity & schema",
                },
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

        <BenchmarkStatusClient manifest={monitorManifest} />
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
          <Link href="/pipeline" className="hover:text-ink">
            Pipeline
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
