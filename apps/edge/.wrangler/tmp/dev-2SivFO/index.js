var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/gate.ts
var VID_COOKIE = "bs_vid";
var TAGS_COOKIE = "bs_tags";
var ALLOWED_TAGS = ["internal", "beta"];
var FLAG_SITE_ACCESS = "site-access";
var FLAG_SEARCH_INDEXING = "search-indexing";
var FLAG_SAMPLE_BANNER = "show-sample-banner";
var BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|discordbot|linkedinbot|twitterbot|applebot|gptbot|ccbot|claudebot|perplexity|bytespider|headless/i;
function isBot(userAgent) {
  return !userAgent || BOT_RE.test(userAgent);
}
__name(isBot, "isBot");
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
__name(parseCookies, "parseCookies");
function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=Lax`;
}
__name(cookie, "cookie");
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var isValidVid = /* @__PURE__ */ __name((v) => !!v && UUID_RE.test(v), "isValidVid");
var enc = new TextEncoder();
var b64url = /* @__PURE__ */ __name((buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64url");
var fromB64url = /* @__PURE__ */ __name((s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), "fromB64url");
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify"
  ]);
}
__name(hmacKey, "hmacKey");
async function signTags(tags, secret) {
  const body = b64url(enc.encode(JSON.stringify([...new Set(tags)].sort())));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}
__name(signTags, "signTags");
async function verifyTags(value, secret) {
  if (!value || !secret) return [];
  const [body, sig] = value.split(".");
  if (!body || !sig) return [];
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sig), enc.encode(body));
    if (!ok) return [];
    const parsed = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return Array.isArray(parsed) ? parsed.filter((t) => ALLOWED_TAGS.includes(t)) : [];
  } catch {
    return [];
  }
}
__name(verifyTags, "verifyTags");
function safeEqual(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
__name(safeEqual, "safeEqual");
function isValidCode(code, list) {
  if (!code || !list) return false;
  return list.split(",").map((c) => c.trim()).filter(Boolean).some((c) => safeEqual(c, code));
}
__name(isValidCode, "isValidCode");
function isPassthrough(pathname) {
  return pathname.startsWith("/_next/") || pathname.startsWith("/__gate/") || pathname === "/favicon.ico" || /\.(svg|png|jpg|jpeg|webp|ico|css|js|woff2?|map)$/.test(pathname);
}
__name(isPassthrough, "isPassthrough");
function robotsTxt(indexing) {
  return indexing ? "User-agent: *\nAllow: /\n" : "User-agent: *\nDisallow: /\n";
}
__name(robotsTxt, "robotsTxt");

// src/index.ts
var YEAR = 60 * 60 * 24 * 365;
var CANONICAL_HOST = "nacho3.org";
var src_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === `www.${CANONICAL_HOST}`) {
      url.hostname = CANONICAL_HOST;
      return Response.redirect(url.toString(), 301);
    }
    const cookies = parseCookies(request.headers.get("cookie"));
    const bot = isBot(request.headers.get("user-agent"));
    const tags = await verifyTags(cookies[TAGS_COOKIE], env.GATE_SECRET);
    const setCookies = [];
    let vid = cookies[VID_COOKIE];
    if (!bot && !isValidVid(vid)) {
      vid = crypto.randomUUID();
      setCookies.push(cookie(VID_COOKIE, vid, YEAR));
    }
    const ctx = {
      targetingKey: bot ? "crawler" : vid,
      country: request.cf?.country ?? "unknown",
      tags: bot ? ["crawler"] : tags
    };
    if (url.pathname.startsWith("/__gate/")) {
      return gateEndpoint(url, env, tags, setCookies);
    }
    const indexing = await env.FLAGS.getBooleanValue(FLAG_SEARCH_INDEXING, false, ctx).catch(() => false);
    if (url.pathname === "/robots.txt") {
      return new Response(robotsTxt(indexing), { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    if (isPassthrough(url.pathname)) {
      return env.ASSETS.fetch(request);
    }
    const details = await env.FLAGS.getStringDetails(FLAG_SITE_ACCESS, "coming-soon", ctx).catch((e) => ({
      value: "coming-soon",
      reason: "ERROR",
      errorCode: String(e)
    }));
    let access = details.value === "full" ? "full" : "coming-soon";
    if (bot && !indexing) access = "coming-soon";
    console.log(
      JSON.stringify({ gate: access, reason: details.reason, error: details.errorCode, tags, bot, path: url.pathname })
    );
    let res;
    if (access === "full") {
      res = await env.ASSETS.fetch(request);
      const showBanner = await env.FLAGS.getBooleanValue(FLAG_SAMPLE_BANNER, true, ctx).catch(() => true);
      if (!showBanner && (res.headers.get("content-type") ?? "").includes("text/html")) {
        res = new HTMLRewriter().on("#sample-banner", { element: /* @__PURE__ */ __name((el) => void el.remove(), "element") }).transform(res);
      }
    } else {
      const cs = await env.ASSETS.fetch(new Request(new URL("/coming-soon", url), request));
      res = new Response(cs.body, { status: 200, headers: cs.headers });
    }
    const out = new Response(res.body, res);
    out.headers.set("cache-control", "private, no-store");
    out.headers.append("vary", "Cookie");
    out.headers.set("x-bs-gate", access);
    if (!indexing) out.headers.set("x-robots-tag", "noindex, nofollow");
    for (const c of setCookies) out.headers.append("set-cookie", c);
    return out;
  }
};
async function gateEndpoint(url, env, current, setCookies) {
  const grant = /* @__PURE__ */ __name(async (tag) => {
    const value = await signTags([...current, tag], env.GATE_SECRET);
    return redirect("/", [...setCookies, cookie(TAGS_COOKIE, value, YEAR)]);
  }, "grant");
  switch (url.pathname) {
    case "/__gate/staff": {
      const key = url.searchParams.get("key") ?? "";
      if (env.STAFF_KEY && safeEqual(key, env.STAFF_KEY)) return grant("internal");
      return redirect("/?invite=invalid", setCookies);
    }
    case "/__gate/beta": {
      const code = (url.searchParams.get("code") ?? "").trim();
      if (isValidCode(code, env.BETA_CODES)) return grant("beta");
      return redirect("/?invite=invalid", setCookies);
    }
    case "/__gate/leave":
      return redirect("/", [...setCookies, cookie(TAGS_COOKIE, "", 0)]);
    default:
      return new Response("Not found", { status: 404 });
  }
}
__name(gateEndpoint, "gateEndpoint");
function redirect(location, cookies) {
  const res = new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
  for (const c of cookies) res.headers.append("set-cookie", c);
  return res;
}
__name(redirect, "redirect");

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-CpuBJ7/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-CpuBJ7/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
