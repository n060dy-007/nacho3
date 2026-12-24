import { describe, expect, it } from "vitest";
import {
  isBot,
  isPassthrough,
  isPublicPage,
  isValidCode,
  isValidVid,
  parseCookies,
  robotsTxt,
  safeEqual,
  signTags,
  verifyTags,
} from "../src/gate";

const SECRET = "test-secret-please-change";

describe("signed tag cookie", () => {
  it("round-trips allowed tags", async () => {
    const v = await signTags(["beta", "internal", "beta"], SECRET);
    expect(await verifyTags(v, SECRET)).toEqual(["beta", "internal"]);
  });
  it("rejects a tampered payload", async () => {
    const v = await signTags(["beta"], SECRET);
    const forged = btoa(JSON.stringify(["internal"])).replace(/=+$/, "") + "." + v.split(".")[1];
    expect(await verifyTags(forged, SECRET)).toEqual([]);
  });
  it("rejects a wrong secret and garbage", async () => {
    const v = await signTags(["internal"], SECRET);
    expect(await verifyTags(v, "other")).toEqual([]);
    expect(await verifyTags("nope", SECRET)).toEqual([]);
    expect(await verifyTags(undefined, SECRET)).toEqual([]);
    expect(await verifyTags(v, "")).toEqual([]);
  });
});

describe("helpers", () => {
  it("detects bots and missing UAs", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("GPTBot/1.0")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15")).toBe(false);
  });
  it("parses cookies", () => {
    expect(parseCookies("a=1; bs_vid=abc%20d; x")).toEqual({ a: "1", bs_vid: "abc d" });
  });
  it("validates visitor ids", () => {
    expect(isValidVid(crypto.randomUUID())).toBe(true);
    expect(isValidVid("crawler")).toBe(false);
    expect(isValidVid(undefined)).toBe(false);
  });
  it("checks invite codes in constant time", () => {
    expect(isValidCode("FIZZ-01", "FIZZ-01, FIZZ-02")).toBe(true);
    expect(isValidCode("FIZZ-03", "FIZZ-01,FIZZ-02")).toBe(false);
    expect(isValidCode("", "FIZZ-01")).toBe(false);
    expect(isValidCode("FIZZ-01", undefined)).toBe(false);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
  it("passes through static assets but gates pages", () => {
    expect(isPassthrough("/_next/static/chunks/a.js")).toBe(true);
    expect(isPassthrough("/favicon.ico")).toBe(true);
    expect(isPassthrough("/")).toBe(false);
    expect(isPassthrough("/index.txt")).toBe(false); // RSC payloads are gated too
    expect(isPassthrough("/robots.txt")).toBe(false);
    expect(isPassthrough("/coming-soon")).toBe(false);
  });
  it("allows public pages and their RSC payloads without gating", () => {
    expect(isPublicPage("/benchmarks")).toBe(true);
    expect(isPublicPage("/benchmarks/")).toBe(true);
    expect(isPublicPage("/benchmarks.txt")).toBe(true);
    expect(isPublicPage("/benchmarks/__next.page.txt")).toBe(true);
    expect(isPublicPage("/occupations")).toBe(true);
    expect(isPublicPage("/occupations/")).toBe(true);
    expect(isPublicPage("/occupations.txt")).toBe(true);
    expect(isPublicPage("/occupations/__next.page.txt")).toBe(true);
    expect(isPublicPage("/pipeline")).toBe(true);
    expect(isPublicPage("/pipeline/")).toBe(true);
    expect(isPublicPage("/pipeline.txt")).toBe(true);
    expect(isPublicPage("/pipeline/__next.page.txt")).toBe(true);
    expect(isPublicPage("/status")).toBe(true);
    expect(isPublicPage("/status/")).toBe(true);
    expect(isPublicPage("/status.txt")).toBe(true);
    expect(isPublicPage("/status/__next.page.txt")).toBe(true);
    expect(isPublicPage("/monitor-manifest.json")).toBe(true);
    expect(isPublicPage("/privacy")).toBe(true);
    expect(isPublicPage("/privacy.txt")).toBe(true);
    expect(isPublicPage("/")).toBe(false);
    expect(isPublicPage("/index.txt")).toBe(false);
  });
  it("serves robots.txt per indexing flag", () => {
    expect(robotsTxt(false)).toContain("Disallow: /");
    expect(robotsTxt(true)).toContain("Allow: /");
  });
});
