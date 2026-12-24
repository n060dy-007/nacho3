/**
 * Pure gate logic for the NaCHO3.org rollout: no Workers globals, so it can be unit-tested in Node.
 */

export const VID_COOKIE = "bs_vid";
export const TAGS_COOKIE = "bs_tags";
export const ALLOWED_TAGS = ["internal", "beta"] as const;
export type Tag = (typeof ALLOWED_TAGS)[number];

export const FLAG_SITE_ACCESS = "site-access";
export const FLAG_SEARCH_INDEXING = "search-indexing";
export const FLAG_SAMPLE_BANNER = "show-sample-banner";
export const FLAG_WAITLIST_FORM = "waitlist-form";

export type SiteAccess = "full" | "coming-soon";

const BOT_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|discordbot|linkedinbot|twitterbot|applebot|gptbot|ccbot|claudebot|perplexity|bytespider|headless/i;

export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT_RE.test(userAgent);
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cookie(name: string, value: string, maxAgeSec: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=Lax`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidVid = (v: string | undefined): v is string => !!v && UUID_RE.test(v);

/** Signed tag cookie format: base64url(json).base64url(hmac-sha256). */

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signTags(tags: Tag[], secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify([...new Set(tags)].sort())));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

export async function verifyTags(value: string | undefined, secret: string): Promise<Tag[]> {
  if (!value || !secret) return [];
  const [body, sig] = value.split(".");
  if (!body || !sig) return [];
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sig), enc.encode(body));
    if (!ok) return [];
    const parsed: unknown = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return Array.isArray(parsed) ? parsed.filter((t): t is Tag => (ALLOWED_TAGS as readonly string[]).includes(t)) : [];
  } catch {
    return [];
  }
}

/** Constant-time string compare (length leak only). */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function isValidCode(code: string, list: string | undefined): boolean {
  if (!code || !list) return false;
  return list
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .some((c) => safeEqual(c, code));
}

/** Pages everyone can read whatever their ring (privacy notice, occupation scorer, pipeline monitor, status, and benchmark directory). */
export const PUBLIC_PAGES = new Set([
  "/privacy",
  "/privacy/",
  "/benchmarks",
  "/benchmarks/",
  "/occupations",
  "/occupations/",
  "/pipeline",
  "/pipeline/",
  "/status",
  "/status/",
  "/monitor-manifest.json",
]);

export function isPublicPage(pathname: string): boolean {
  return (
    PUBLIC_PAGES.has(pathname) ||
    pathname === "/privacy.txt" ||
    pathname.startsWith("/privacy/") ||
    pathname === "/benchmarks.txt" ||
    pathname.startsWith("/benchmarks/") ||
    pathname === "/occupations.txt" ||
    pathname.startsWith("/occupations/") ||
    pathname === "/pipeline.txt" ||
    pathname.startsWith("/pipeline/") ||
    pathname === "/status.txt" ||
    pathname.startsWith("/status/")
  );
}

/** Paths the gate never blocks: build assets and images shared by both variants. */
export function isPassthrough(pathname: string): boolean {
  return (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    /\.(svg|png|jpg|jpeg|webp|ico|css|js|woff2?|map)$/.test(pathname)
  );
}

export function robotsTxt(indexing: boolean): string {
  return indexing ? "User-agent: *\nAllow: /\n" : "User-agent: *\nDisallow: /\n";
}
