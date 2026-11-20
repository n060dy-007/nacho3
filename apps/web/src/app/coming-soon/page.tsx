import type { Metadata } from "next";
import InviteForm from "./InviteForm";

export const metadata: Metadata = {
  title: "Baking Soda: coming soon | NaCHO3.org",
  robots: { index: false, follow: false },
};

export default function ComingSoon() {
  return (
    <main className="bubbles flex flex-1 items-center justify-center bg-gradient-to-br from-soda-900 via-soda-700 to-soda-500 px-4 py-24 text-white">
      <div className="w-full max-w-xl text-center">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 font-mono text-sm ring-1 ring-white/25">
          NaH
        </span>
        <p className="mt-6 font-mono text-sm text-soda-100/80">NaHCO₃ · the AI/SI benchmark</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Baking Soda is rising.</h1>
        <p className="mt-4 text-lg text-soda-100">
          An open, reproducible benchmark for AI and SI models. We&apos;re letting people in gradually while we
          check the results.
        </p>
        <InviteForm />
        <p className="mt-10 text-xs text-soda-100/60">NaCHO3.org · Code Apache-2.0 · Data CC BY 4.0</p>
      </div>
    </main>
  );
}
