"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id: string) => void;
    };
  }
}

// Public sitekey, baked in at build time. The default is Cloudflare's always-pass test key for local dev.
const SITEKEY = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY ?? "1x00000000000000000000AA";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type State = { kind: "idle" | "sending" | "done" | "error"; message?: string };

export default function WaitlistForm() {
  const widgetEl = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    const render = () => {
      if (!window.turnstile || !widgetEl.current || widgetId.current) return;
      widgetId.current = window.turnstile.render(widgetEl.current, {
        sitekey: SITEKEY,
        action: "waitlist",
        appearance: "interaction-only",
        callback: (t: string) => setToken(t),
        "expired-callback": () => setToken(""),
      });
    };
    if (window.turnstile) return render();
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    if (!s) {
      s = document.createElement("script");
      s.src = SCRIPT;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", render);
    return () => s?.removeEventListener("load", render);
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState({ kind: "sending" });
    const data = new FormData(e.currentTarget);
    data.set("cf-turnstile-response", token);
    try {
      const r = await fetch("/api/waitlist", { method: "POST", body: data });
      const body = (await r.json()) as { ok: boolean; message?: string };
      setState(body.ok ? { kind: "done", message: body.message } : { kind: "error", message: body.message });
    } catch {
      setState({ kind: "error", message: "Something went wrong. Try again." });
    }
    // Turnstile tokens work once; get a fresh one for any retry.
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    setToken("");
  }

  if (state.kind === "done") {
    return (
      <p id="waitlist" role="status" className="mt-8 rounded-md bg-card p-4 text-sm shadow-border">
        {state.message}
      </p>
    );
  }

  return (
    <form id="waitlist" onSubmit={submit} className="mt-8 flex max-w-md flex-wrap gap-2">
      <label htmlFor="email" className="w-full text-sm text-muted">
        Join the waitlist
      </label>
      <input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="you@example.com"
        className="h-10 min-w-0 flex-1 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover"
      />
      <button
        type="submit"
        disabled={state.kind === "sending" || !token}
        className="h-10 rounded-md bg-accent px-4 text-sm font-semibold text-paper hover:opacity-90 disabled:opacity-50"
      >
        {state.kind === "sending" ? "Joining" : "Join"}
      </button>
      <label className="flex w-full items-start gap-2 text-xs text-muted">
        <input type="checkbox" name="consent" value="yes" required className="mt-0.5 accent-[var(--accent)]" />
        <span>
          Email me a confirmation link and, later, an invite code. See the <a href="/privacy" className="text-accent underline">privacy notice</a>.
        </span>
      </label>
      <div ref={widgetEl} className="w-full" />
      {state.kind === "error" && (
        <p role="alert" className="w-full text-sm text-error">
          {state.message}
        </p>
      )}
    </form>
  );
}
