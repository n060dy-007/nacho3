"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getInvalid = () => new URLSearchParams(window.location.search).get("invite") === "invalid";

export default function InviteForm() {
  const invalid = useSyncExternalStore(subscribe, getInvalid, () => false);

  return (
    <form action="/__gate/beta" method="post" className="mt-8 flex max-w-sm flex-wrap gap-2">
      <label htmlFor="code" className="w-full text-sm text-muted">
        Have an invite code?
      </label>
      <input
        id="code"
        name="code"
        required
        autoComplete="off"
        className="h-10 min-w-0 flex-1 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_22%,transparent),var(--shadow-border-hover)]"
      />
      <button type="submit" className="h-10 rounded-md bg-accent px-4 text-sm font-semibold text-paper hover:opacity-90">
        Enter
      </button>
      {invalid && (
        <p role="alert" className="w-full text-sm text-error">
          That invite code isn&apos;t valid.
        </p>
      )}
    </form>
  );
}
