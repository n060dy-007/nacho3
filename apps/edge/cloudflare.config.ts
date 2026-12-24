import { bindings, defineConfig, triggers } from "cf/config";

/**
 * NaCHO3.org gate Worker. Serves the static Next.js export (apps/web/out, see wrangler.config.ts)
 * behind the Flagship `site-access` flag, plus the waitlist and invite routes.
 * Runbooks: ../../docs/rollout.md and ../../docs/waitlist.md
 *
 * Email sending needs the Workers Paid plan. The EMAIL binding is attached only when the deploy
 * runs with EMAIL_SENDING=1; until then signups are stored and confirmations wait for the cron.
 */
const emailSending = process.env.EMAIL_SENDING === "1";
const alertWebhook = process.env.ALERT_WEBHOOK === "1";
const flagshipAppId = process.env.FLAGSHIP_APP_ID || process.env.CF_FLAGSHIP_APP_ID || "d1a54f6e-c612-426c-b8ec-52d290b06ae9";
const d1DatabaseName = process.env.CF_D1_DATABASE_NAME || "nacho3-waitlist";
const d1DatabaseId = process.env.CF_D1_DATABASE_ID || "72177319-8f41-4b65-bf69-17dd92896c0c";
const siteOrigin = process.env.CF_SITE_ORIGIN || "https://nacho3.org";
const domains = process.env.CF_DOMAINS
  ? process.env.CF_DOMAINS.split(",").map((d: string) => d.trim()).filter(Boolean)
  : ["nacho3.org", "www.nacho3.org"];

export default defineConfig({
  worker: {
    name: process.env.CF_WORKER_NAME || "nacho3-web",
    compatibilityDate: "2026-11-20",
    entrypoint: "./src/index.ts",
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
      // Gate every request except hashed build assets and images (identical for every visitor).
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*.svg", "!/favicon.ico"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Flagship app "nacho3-web" (not a secret). Local dev uses the local flag store.
      FLAGS: bindings.flagship({ id: flagshipAppId }),
      DB: bindings.d1({ name: d1DatabaseName, id: d1DatabaseId }),
      RL_SIGNUP: bindings.rateLimit({ namespace: "1001", simple: { limit: 5, period: 60 } }),
      RL_REDEEM: bindings.rateLimit({ namespace: "1002", simple: { limit: 10, period: 60 } }),
      ...(emailSending ? { EMAIL: bindings.sendEmail() } : {}),
      ...(alertWebhook ? { ALERT_WEBHOOK_URL: bindings.secret() } : {}),
      EMAIL_FROM: bindings.text(process.env.CF_EMAIL_FROM || "hello@invites.nacho3.org"),
      SITE_ORIGIN: bindings.text(siteOrigin),
      TURNSTILE_HOSTNAMES: bindings.text(process.env.CF_TURNSTILE_HOSTNAMES || "nacho3.org"),
      // "1" only in .dev.vars, so local dev can use Turnstile test keys. Must stay "0" in production.
      TURNSTILE_ALLOW_TEST_KEY: bindings.text("0"),
      GATE_SECRET: bindings.secret(),
      STAFF_KEY: bindings.secret(),
      BETA_CODES: bindings.secret(),
      TURNSTILE_SECRET: bindings.secret(),
      MAILING_ADDRESS: bindings.secret(),
    },
    triggers: [
      triggers.scheduled({ schedule: "0 15 * * *" }),
      triggers.scheduled({ schedule: "0 */6 * * *" }),
    ],
    domains,
    observability: {
      enabled: true,
      redactQueryString: true,
      issues: { enabled: true },
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
      traces: { enabled: true, headSamplingRate: 0.1, persist: true },
    },
  },
});
