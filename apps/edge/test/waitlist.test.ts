import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  isPlausibleEmail,
  newInviteCode,
  newToken,
  normalizeCode,
  normalizeEmail,
  sha256,
  unsubToken,
  verifyUnsubToken,
} from "../src/waitlist/util";

describe("invite codes", () => {
  it("look like XXXX-XXXX-XXXX in Crockford base32", () => {
    for (let i = 0; i < 50; i++) expect(newInviteCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });
  it("are unique across many draws", () => {
    const seen = new Set(Array.from({ length: 2000 }, newInviteCode));
    expect(seen.size).toBe(2000);
  });
  it("normalize typing variations to the same hash", async () => {
    const code = "7K2Q-M9XA-4T0R";
    const typed = [" 7k2q m9xa 4t0r ", "7K2QM9XA4TOR", "7k2q-m9xa-4t0r"];
    const want = await sha256(normalizeCode(code));
    for (const t of typed) expect(await sha256(normalizeCode(t))).toBe(want);
  });
});

describe("tokens", () => {
  it("are 128-bit url-safe", () => {
    const t = newToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newToken()).not.toBe(t);
  });
  it("unsubscribe tokens verify only with the right secret and id", async () => {
    const id = crypto.randomUUID();
    const t = await unsubToken(id, "s1");
    expect(await verifyUnsubToken(t, "s1")).toBe(id);
    expect(await verifyUnsubToken(t, "s2")).toBeNull();
    expect(await verifyUnsubToken(`${crypto.randomUUID()}.${t.split(".")[1]}`, "s1")).toBeNull();
    expect(await verifyUnsubToken("garbage", "s1")).toBeNull();
    expect(await verifyUnsubToken(t, "")).toBeNull();
  });
});

describe("email", () => {
  it("normalizes case and whitespace", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
  });
  it("accepts plausible addresses and rejects junk", () => {
    expect(isPlausibleEmail("ada@example.com")).toBe(true);
    expect(isPlausibleEmail("a.b+tag@sub.example.co.uk")).toBe(true);
    for (const bad of ["", "ada", "ada@", "@example.com", "ada@example", "a da@example.com", `${"a".repeat(250)}@x.io`]) {
      expect(isPlausibleEmail(bad)).toBe(false);
    }
  });
  it("escapes html", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
