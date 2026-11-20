import { escapeHtml } from "./util";

/** Minimal server-rendered page in the site theme (Flexoki + Paper Mono fallback stack). */
export function page(title: string, bodyHtml: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)} | Baking Soda</title>
<style>
:root{--paper:#fffcf0;--ink:#100f0f;--muted:#6f6e69;--quiet:#878580;--accent:#24837b;--error:#af3029;--card:#fffcf094;--shadow:0 0 0 1px #100f0f14,0 1px 2px -1px #100f0f0f,0 2px 4px 0 #100f0f0a;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--paper:#100f0f;--ink:#cecdc3;--muted:#878580;--quiet:#6f6e69;--accent:#3aa99f;--error:#d14d41;--card:#1c1b1ab8;--shadow:0 0 0 1px #cecdc314,0 1px 2px -1px #00000052,0 2px 4px 0 #0000003d;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:6rem 1rem;background:var(--paper);color:var(--ink);font:15px/1.6 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
main{width:100%;max-width:36rem}.brand{font-weight:600}.brand span{color:var(--quiet);font-weight:400;margin-left:.25rem}
h1{font-size:1.9rem;line-height:1.2;margin:1.5rem 0 1rem}p{color:var(--muted)}a{color:var(--accent)}
button{height:2.5rem;padding:0 1rem;border:0;border-radius:6px;background:var(--accent);color:var(--paper);font:inherit;font-weight:600;cursor:pointer}
button.secondary{background:transparent;color:var(--muted);box-shadow:var(--shadow)}
form{margin-top:1.5rem;display:flex;gap:.5rem;flex-wrap:wrap}input{height:2.5rem;flex:1;min-width:0;padding:0 .75rem;border:0;border-radius:6px;background:var(--card);box-shadow:var(--shadow);color:var(--ink);font:inherit}
.error{color:var(--error)}
</style></head><body><main><p class="brand">Baking Soda<span>NaHCO₃</span></p>${bodyHtml}</main></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
  });
}

/** A page whose only action is a POST button, so link scanners that GET the URL change nothing. */
export function confirmPage(title: string, text: string, action: string, fields: Record<string, string>, button: string): Response {
  const hidden = Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`)
    .join("");
  return page(title, `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p><form method="post" action="${escapeHtml(action)}">${hidden}<button type="submit">${escapeHtml(button)}</button></form>`);
}
