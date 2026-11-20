import { bindings, defineConfig } from "cf/config";

/**
 * NaCHO3.org gate Worker. Serves the static Next.js export (apps/web/out, see wrangler.config.ts)
 * behind the Flagship `site-access` flag. Rollout runbook: ../../docs/rollout.md
 */
export default defineConfig({
  worker: {
    name: "nacho3-web",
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
      // Flagship app "nacho3-web". Replace with the real app ID after `cf flagship apps create`.
      FLAGS: bindings.flagship({ id: process.env.FLAGSHIP_APP_ID ?? "REPLACE_WITH_FLAGSHIP_APP_ID" }),
      GATE_SECRET: bindings.secret(),
      STAFF_KEY: bindings.secret(),
      BETA_CODES: bindings.secret(),
    },
    domains: ["nacho3.org", "www.nacho3.org"],
    observability: { enabled: true },
  },
});
