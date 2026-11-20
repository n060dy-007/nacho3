/** Pure helpers for the waitlist (no Workers globals beyond Web Crypto), unit-tested in Node. */

const enc = new TextEncoder();

export const CONSENT_VERSION = "2026-11-20";
export const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
export const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const PENDING_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Stable unsubscribe token for a waitlist id. Stateless, so every email can carry the same link. */
export async function unsubToken(id: string, secret: string): Promise<string> {
  return `${id}.${(await hmacHex(secret, `unsub:${id}`)).slice(0, 32)}`;
}

/** Returns the waitlist id if the token is genuine, otherwise null. */
export async function verifyUnsubToken(token: string, secret: string): Promise<string | null> {
  const id = token.split(".")[0];
  if (!id || !secret) return null;
  const expected = await unsubToken(id, secret);
  if (expected.length !== token.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0 ? id : null;
}

/** 128-bit URL-safe random token for confirm and unsubscribe links. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Crockford base32 without I, L, O, U, so codes are easy to read and type.
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Invite code like 7K2Q-M9XA-4T0R (60 bits). */
export function newInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map((b) => CROCKFORD[b & 31]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/** Canonical form for hashing a typed code: uppercase, no separators, common look-alikes mapped. */
export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

// Deliberately simple: one @, a dot in the domain, no spaces. The confirmation email is the real check.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isPlausibleEmail(input: string): boolean {
  const e = input.trim();
  return e.length <= 254 && EMAIL_RE.test(e);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
