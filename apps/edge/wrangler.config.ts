// Build settings for the Wrangler bundler (used by `cf build` / `cf deploy`).
// The static site is produced by `npm run build` in apps/web (Next.js `output: "export"`).
export default {
  assetsDirectory: "../web/out",
};
