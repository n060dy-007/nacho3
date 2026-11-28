export type StatusFilter = "all" | "passed" | "failed" | "error" | "flagged";
export type StreamState = "idle" | "connecting" | "live" | "error";

export const fmtMs = (n: number) => `${Math.round(n)} ms`;
export const fmtCost = (n: number) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
export const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";

export const STAGE_LABELS = [
  { id: 0, title: "1. Input & Prompt", subtitle: "Template + SHA-256" },
  { id: 1, title: "2. Context & Route", subtitle: "Tokens + seed" },
  { id: 2, title: "3. Model Inference", subtitle: "Latency + tok/s" },
  { id: 3, title: "4. Grader & Rules", subtitle: "Verdict + style check" },
  { id: 4, title: "5. Output & Cost", subtitle: "Score + USD spend" },
] as const;
