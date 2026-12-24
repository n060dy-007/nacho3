import type { Metadata } from "next";
import Link from "next/link";
import BakingSodaMeme from "@/components/BakingSodaMeme";
import MoleculeBackground from "@/components/MoleculeBackground";
import ThemeToggle from "@/components/ThemeToggle";
import InviteForm from "./InviteForm";
import WaitlistForm from "./WaitlistForm";

export const metadata: Metadata = {
  title: "Baking Soda: coming soon | NaCHO3.org",
  robots: { index: false, follow: false },
};

export default function ComingSoon() {
  return (
    <main className="flex flex-1 items-center px-4 py-24 sm:px-6">
      <MoleculeBackground variant="vivid" />
      <div className="mx-auto w-full max-w-7xl">
        <div className="max-w-xl">
          <div className="flex items-center justify-between gap-4">
            <p className="font-semibold">
              Baking Soda <span className="ml-1 font-normal text-quiet">NaHCO₃</span>
            </p>
            <ThemeToggle />
          </div>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">Not open yet.</h1>
          <p className="mt-4 text-muted">
            Baking Soda is an open source tool to create your personal AI benchmark scores.
          </p>
          <WaitlistForm />
          <InviteForm />
          <BakingSodaMeme className="mt-8" />
          <p className="mt-10 text-xs text-quiet">
            NaCHO3.org · <Link href="/occupations" className="hover:text-ink">Occupations</Link> ·{" "}
            <Link href="/benchmarks" className="hover:text-ink">Benchmarks</Link> ·{" "}
            <Link href="/pipeline" className="hover:text-ink">Pipeline</Link> ·{" "}
            <Link href="/status" className="hover:text-ink">Status</Link> ·{" "}
            <Link href="/privacy" className="hover:text-ink">Privacy</Link> ·{" "}
            <a
              href="https://github.com/n060dy-007/nacho3"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-ink"
            >
              GitHub
            </a>
          </p>
        </div>
      </div>
    </main>
  );
}
