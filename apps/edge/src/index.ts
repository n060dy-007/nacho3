/**
 * NaCHO3.org gate Worker.
 *
 * Every HTML request is checked against the Flagship flag `site-access`:
 *   "full"        -> the Baking Soda site (static assets from apps/web/out)
 *   "coming-soon" -> /coming-soon (the default; the binding returns it if evaluation fails)
 *
 * Evaluation context: { targetingKey: <bs_vid cookie>, country, tags: ["internal" | "beta"] }
 * Waitlist and invite routes live in ./waitlist. See docs/rollout.md and docs/waitlist.md.
 */
import {
  FLAG_SAMPLE_BANNER,
  FLAG_WAITLIST_FORM,
  isPublicPage,
  FLAG_SEARCH_INDEXING,
  FLAG_SITE_ACCESS,
  TAGS_COOKIE,
  VID_COOKIE,
  cookie,
  isBot,
  isPassthrough,
  isValidCode,
  isValidVid,
  parseCookies,
  robotsTxt,
  safeEqual,
  signTags,
  verifyTags,
  type SiteAccess,
  type Tag,
} from "./gate";
import { handleMonitorRoutes, runMonitorCheck, WAITLIST_CRON } from "./monitor";
import { handleWaitlist, redeemInvite, runCron, type WaitlistEnv } from "./waitlist";
import { confirmPage } from "./waitlist/pages";

export interface Env extends WaitlistEnv {
  FLAGS: Flagship;
  ASSETS: Fetcher;
  /** HMAC secret for the signed tags cookie and unsubscribe tokens. */
  GATE_SECRET: string;
  /** Secret for the staff link: /__gate/staff?key=... */
  STAFF_KEY: string;
  /** Comma-separated operator invite codes (reusable, for testing). Waitlist codes live in D1. */
  BETA_CODES: string;
  /** Optional webhook URL for benchmark monitor alerts (set ALERT_WEBHOOK=1 when deploying). */
  ALERT_WEBHOOK_URL?: string;
}

const YEAR = 60 * 60 * 24 * 365;
const CANONICAL_HOST = "nacho3.org";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.hostname === `www.${CANONICAL_HOST}`) {
      url.hostname = CANONICAL_HOST;
      return Response.redirect(url.toString(), 301);
    }

    const cookies = parseCookies(request.headers.get("cookie"));
    const bot = isBot(request.headers.get("user-agent"));
    const tags = await verifyTags(cookies[TAGS_COOKIE], env.GATE_SECRET);

    const monitorRes = await handleMonitorRoutes(request, env, url, tags);
    if (monitorRes) return monitorRes;

    const waitlist = await handleWaitlist(request, env, ctx, url);
    if (waitlist) return waitlist;

    const setCookies: string[] = [];

    // Stable visitor id → sticky percentage bucketing. Bots never get one.
    let vid = cookies[VID_COOKIE];
    if (!bot && !isValidVid(vid)) {
      vid = crypto.randomUUID();
      setCookies.push(cookie(VID_COOKIE, vid, YEAR));
    }

    const flagCtx: FlagshipEvaluationContext = {
      targetingKey: bot ? "crawler" : vid,
      country: (request as Request & { cf?: { country?: string } }).cf?.country ?? "unknown",
      tags: bot ? ["crawler"] : tags,
    };

    if (url.pathname.startsWith("/__gate/")) {
      return gateEndpoint(request, url, env, tags, setCookies);
    }

    const indexing = await env.FLAGS.getBooleanValue(FLAG_SEARCH_INDEXING, false, flagCtx);

    if (url.pathname === "/robots.txt") {
      return new Response(robotsTxt(indexing), { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    if (isPassthrough(url.pathname) || isPublicPage(url.pathname)) {
      return env.ASSETS.fetch(request);
    }

    const details = await env.FLAGS.getStringDetails(FLAG_SITE_ACCESS, "coming-soon", flagCtx);
    let access: SiteAccess = details.value === "full" ? "full" : "coming-soon";
    // Crawlers only see the real site once indexing is turned on (GA).
    if (bot && !indexing) access = "coming-soon";

    console.log(
      JSON.stringify({ gate: access, reason: details.reason, error: details.errorCode, tags, bot, path: url.pathname }),
    );

    let res: Response;
    if (access === "full") {
      res = await env.ASSETS.fetch(request);
      const showBanner = await env.FLAGS.getBooleanValue(FLAG_SAMPLE_BANNER, true, flagCtx);
      if (!showBanner && (res.headers.get("content-type") ?? "").includes("text/html")) {
        res = new HTMLRewriter()
          .on("#sample-banner", { element: (el) => void el.remove() })
          .transform(res);
      }
    } else {
      const cs = await env.ASSETS.fetch(new Request(new URL("/coming-soon", url), request));
      res = new Response(cs.body, { status: 200, headers: cs.headers });
      if (!(await env.FLAGS.getBooleanValue(FLAG_WAITLIST_FORM, true, flagCtx))) {
        res = new HTMLRewriter().on("#waitlist", { element: (el) => void el.remove() }).transform(res);
      }
    }

    const out = new Response(res.body, res);
    out.headers.set("cache-control", "private, no-store");
    out.headers.append("vary", "Cookie");
    out.headers.set("x-bs-gate", access);
    if (!indexing) out.headers.set("x-robots-tag", "noindex, nofollow");
    for (const c of setCookies) out.headers.append("set-cookie", c);
    return out;
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (event.cron === WAITLIST_CRON) {
      ctx.waitUntil(runCron(env));
    } else {
      ctx.waitUntil(runMonitorCheck(env, "cron"));
    }
  },
} satisfies ExportedHandler<Env>;

async function gateEndpoint(request: Request, url: URL, env: Env, current: Tag[], setCookies: string[]): Promise<Response> {
  const grant = async (tag: Tag) => {
    const value = await signTags([...current, tag], env.GATE_SECRET);
    return redirect("/", [...setCookies, cookie(TAGS_COOKIE, value, YEAR)]);
  };

  switch (url.pathname) {
    case "/__gate/staff": {
      const key = url.searchParams.get("key") ?? "";
      if (env.STAFF_KEY && safeEqual(key, env.STAFF_KEY)) return grant("internal");
      return redirect("/?invite=invalid", setCookies);
    }
    case "/__gate/beta": {
      // GET only shows a button: mail scanners open links, and must not use up a single-use code.
      if (request.method !== "POST") {
        const code = url.searchParams.get("code") ?? "";
        if (!code) return redirect("/", setCookies);
        return confirmPage("Your invite", "Press the button to open Baking Soda. The code works once.", "/__gate/beta", { code }, "Open Baking Soda");
      }
      const form = await request.formData().catch(() => null);
      const code = String(form?.get("code") ?? "").trim();
      if (isValidCode(code, env.BETA_CODES) || (await redeemInvite(env, request, code))) return grant("beta");
      return redirect("/?invite=invalid", setCookies);
    }
    case "/__gate/leave":
      return redirect("/", [...setCookies, cookie(TAGS_COOKIE, "", 0)]);
    default:
      return new Response("Not found", { status: 404 });
  }
}

function redirect(location: string, cookies: string[]): Response {
  const res = new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
  for (const c of cookies) res.headers.append("set-cookie", c);
  return res;
}
