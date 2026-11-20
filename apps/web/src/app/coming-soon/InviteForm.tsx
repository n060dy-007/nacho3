"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getInvalid = () => new URLSearchParams(window.location.search).get("invite") === "invalid";

export default function InviteForm() {
  const invalid = useSyncExternalStore(subscribe, getInvalid, () => false);

  return (
    <form action="/__gate/beta" method="get" className="mx-auto mt-10 flex max-w-sm flex-wrap gap-2">
      <label htmlFor="code" className="sr-only">
        Invite code
      </label>
      <input
        id="code"
        name="code"
        required
        autoComplete="off"
        placeholder="Have an invite code?"
        className="h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-white/10 px-3 text-sm text-white placeholder:text-soda-100/70 outline-none focus:border-white focus:ring-2 focus:ring-white/30"
      />
      <button type="submit" className="h-11 rounded-lg bg-fizz px-4 text-sm font-semibold text-slate-900 hover:brightness-105">
        Enter
      </button>
      {invalid && (
        <p role="alert" className="w-full text-left text-sm text-amber-200">
          That invite code isn&apos;t valid.
        </p>
      )}
    </form>
  );
}
