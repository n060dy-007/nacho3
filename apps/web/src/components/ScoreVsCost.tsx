import type { RankedModel } from "@/lib/data";

/** Headline for the cost chart: the cheapest model that scores within 5 points of the leader. */
export function valueFinding(models: RankedModel[]): string {
  if (models.length === 0) return "No models match the current filters";
  const leader = models[0];
  const close = models
    .filter((m) => leader.sodaScore - m.sodaScore <= 5)
    .sort((a, b) => a.blendedPrice - b.blendedPrice)[0];
  if (!close || close.id === leader.id) return `${leader.name} leads and is also the cheapest of the top models`;
  const ratio = leader.blendedPrice / close.blendedPrice;
  const gap = (leader.sodaScore - close.sodaScore).toFixed(1);
  return `${close.name} is ${gap} points behind ${leader.name} at ${ratio >= 2 ? `1/${Math.round(ratio)}` : `${Math.round((1 / ratio) * 100)}%`} of the price`;
}

/** Score against blended price (log scale), labeled directly. */
export default function ScoreVsCost({
  models,
  scoreLabel = "Soda Score",
}: {
  models: RankedModel[];
  scoreLabel?: string;
}) {
  if (models.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center text-sm text-quiet">
        Adjust the weight or price filters above to plot matching models.
      </div>
    );
  }

  const W = 720;
  const H = 360;
  const pad = { l: 44, r: 24, t: 22, b: 40 };
  const prices = models.map((m) => Math.max(m.blendedPrice, 0.01));
  const minP = Math.log10(Math.min(...prices) * 0.7);
  const maxP = Math.log10(Math.max(...prices) * 1.4);
  const spanP = maxP - minP || 1;
  const scores = models.map((m) => m.sodaScore);
  const minS = Math.floor(Math.min(...scores) / 5) * 5 - 5;
  const maxS = Math.ceil(Math.max(...scores) / 5) * 5 + 5;
  const spanS = maxS - minS || 1;

  const x = (p: number) => pad.l + ((Math.log10(Math.max(p, 0.01)) - minP) / spanP) * (W - pad.l - pad.r);
  const y = (s: number) => H - pad.b - ((s - minS) / spanS) * (H - pad.t - pad.b);

  const xTicks = [0.1, 0.3, 1, 3, 10, 30].filter((t) => Math.log10(t) >= minP && Math.log10(t) <= maxP);
  const yTicks: number[] = [];
  for (let s = minS; s <= maxS; s += 5) yTicks.push(s);

  // Greedy label placement with Paper Mono glyph widths + collision buffer across rendered viewports.
  type Anchor = "start" | "end" | "middle";
  type Box = { x: number; y: number; w: number; h: number };
  const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const points: Box[] = models.map((m) => ({ x: x(m.blendedPrice) - 6, y: y(m.sodaScore) - 6, w: 12, h: 12 }));
  const placed: Box[] = [];
  const labels = models.map((m) => {
    const cx = x(m.blendedPrice);
    const cy = y(m.sodaScore);
    const w = m.name.length * 6.8 + 8;
    const h = 15;
    const spots: [number, number, Anchor][] = [
      [cx + 10, cy + 4, "start"],
      [cx - 10, cy + 4, "end"],
      [cx + 10, cy - 11, "start"],
      [cx + 10, cy + 18, "start"],
      [cx - 10, cy - 11, "end"],
      [cx - 10, cy + 18, "end"],
      [cx, cy - 12, "middle"],
      [cx, cy + 20, "middle"],
      [cx + 10, cy - 23, "start"],
      [cx + 10, cy + 30, "start"],
    ];
    const fits = ([lx, ly, anchor]: [number, number, Anchor]) => {
      const boxX = anchor === "start" ? lx : anchor === "end" ? lx - w : lx - w / 2;
      const box = { x: boxX, y: ly - h + 3, w, h };
      const inside = box.x >= pad.l && box.x + box.w <= W - 4 && box.y >= pad.t && box.y + box.h <= H - pad.b;
      return inside && !placed.some((p) => hit(p, box)) && !points.some((p) => hit(p, box)) ? box : null;
    };
    for (const s of spots) {
      const box = fits(s);
      if (box) {
        placed.push(box);
        return { x: s[0], y: s[1], anchor: s[2] };
      }
    }
    return null;
  });

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full font-mono"
      role="img"
      aria-label={`${scoreLabel} against price per million tokens`}
    >
      {yTicks.map((t) => (
        <g key={`y${t}`}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fill="var(--quiet)" fontSize={11}>
            {t}
          </text>
        </g>
      ))}
      {xTicks.map((t) => (
        <text key={`x${t}`} x={x(t)} y={H - pad.b + 18} textAnchor="middle" fill="var(--quiet)" fontSize={11}>
          ${t}
        </text>
      ))}
      <text x={W - pad.r} y={H - 4} textAnchor="end" fill="var(--muted)" fontSize={11}>
        USD per 1M tokens, log scale
      </text>
      <text x={pad.l} y={pad.t - 6} fill="var(--muted)" fontSize={11}>
        {scoreLabel}
      </text>
      {models.map((m, i) => (
        <g key={m.id}>
          <circle cx={x(m.blendedPrice)} cy={y(m.sodaScore)} r={5} fill={m.open ? "var(--accent)" : "var(--ink)"}>
            <title>{`${m.name} (${m.provider}): ${m.sodaScore.toFixed(1)} at $${m.blendedPrice.toFixed(2)}`}</title>
          </circle>
          {labels[i] && (
            <text
              x={labels[i].x}
              y={labels[i].y}
              textAnchor={labels[i].anchor}
              fill={m.open ? "var(--accent)" : "var(--muted)"}
              fontSize={10}
            >
              {m.name}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
