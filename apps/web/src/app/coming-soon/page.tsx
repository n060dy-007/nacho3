import type { Metadata } from "next";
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
            Baking Soda publishes benchmark scores for AI models. We&apos;re letting people in a few at a time while we
            check the results.
          </p>
          <WaitlistForm />
          <InviteForm />
          <BakingSodaMeme className="mt-8" />
          <p className="mt-10 text-xs text-quiet">
            NaCHO3.org · <a href="/privacy" className="hover:text-ink">Privacy</a>
          </p>
        </div>
      </div>
    </main>
  );
}
