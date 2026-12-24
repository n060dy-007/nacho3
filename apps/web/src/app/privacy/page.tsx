import type { Metadata } from "next";
import Link from "next/link";
import MoleculeBackground from "@/components/MoleculeBackground";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Privacy notice | Baking Soda",
};

export default function Privacy() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 text-sm leading-relaxed">
      <MoleculeBackground variant="subtle" />
      <div className="flex items-center justify-between gap-4">
        <p className="font-semibold">
          <Link href="/">Baking Soda</Link> <span className="ml-1 font-normal text-quiet">NaHCO₃</span>
        </p>
        <ThemeToggle />
      </div>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">Privacy notice</h1>
      <p className="mt-2 text-xs text-quiet">Version 2026-11-20</p>

      <h2 className="mt-8 font-semibold">What we collect</h2>
      <p className="mt-2 text-muted">
        When you join the waitlist: your email address, the date you signed up and confirmed, which version of this
        notice you agreed to, and your country as reported by Cloudflare. We don&apos;t store your IP address or name.
      </p>

      <h2 className="mt-6 font-semibold">What we use it for</h2>
      <p className="mt-2 text-muted">
        To send you a confirmation link and, when it&apos;s your turn, an invite code. Nothing else. We don&apos;t sell
        or share your email, and we don&apos;t send newsletters or marketing to it.
      </p>

      <h2 className="mt-6 font-semibold">Who processes it</h2>
      <p className="mt-2 text-muted">
        Cloudflare hosts the site, stores the waitlist database, and sends the emails. Cloudflare Turnstile checks that
        signups come from people, not bots.
      </p>

      <h2 className="mt-6 font-semibold">How long we keep it</h2>
      <p className="mt-2 text-muted">
        Unconfirmed signups are deleted after 7 days. The waitlist is deleted 90 days after public launch, except for
        people who used their invite. Deleted data stays in database backups for up to 30 days, then expires.
      </p>

      <h2 className="mt-6 font-semibold">Your choices</h2>
      <p className="mt-2 text-muted">
        Every email has a link to unsubscribe or delete your data immediately. You can also ask us through GitHub (
        <a
          href="https://github.com/n060dy-007/nacho3"
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:underline"
        >
          @n060dy-007
        </a>
        ) to see, correct, or delete what we hold about you.
      </p>

      <footer className="mt-12 flex flex-wrap items-center gap-4 border-t border-line pt-6 text-xs text-quiet">
        <Link href="/" className="hover:text-ink">
          Home
        </Link>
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
      </footer>
    </main>
  );
}
