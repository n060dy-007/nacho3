# apps/web

The Baking Soda site. Next.js with `output: "export"`, so `npm run build` writes static files to `out/`. The gate Worker in `../edge` serves them.

```sh
npm install
npm run dev     # localhost:3000
npm run build   # static export to out/
```

The page reads `../../data/leaderboard.json` at build time. The theme uses the Flexoki palette and the Paper Mono font, matching app.socratink.ai, and switches to dark mode with the OS setting.
