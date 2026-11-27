import type { AccessFilter } from "@/lib/scoring";

export type SortKey = "rank" | "rankDelta" | "name" | "personalScore" | "blendedPrice" | "context" | string;
export type Sort = { key: SortKey; dir: 1 | -1 };

export type SavedProfile = {
  id: string;
  name: string;
  roleId: string;
  blendRoleId: string | null;
  blendPct: number;
  weights: Record<string, number>;
  access: AccessFilter;
  maxPrice: number | null;
  minContext: number | null;
};

export const fmtCtx = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${Math.round(n / 1000)}K`);
export const fmtPrice = (n: number) => `$${n.toFixed(2)}`;
export const fmtUsd = (n: number) => (n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
export const control = "h-9 rounded-md bg-card px-3 text-sm shadow-border outline-none focus:shadow-border-hover";
