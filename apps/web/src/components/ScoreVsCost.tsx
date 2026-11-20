import type { RankedModel } from "@/lib/data";

/** Server-rendered SVG: Soda Score vs. blended price (log scale). */
export default function ScoreVsCost({ models }: { models: RankedModel[] }) {
  const W = 720;
  const H = 360;
  const pad = { l: 52, r: 24, t: 20, b: 44 };
  const prices = models.map((m) => m.blendedPrice);
  const minP = Math.log10(Math.min(...prices) * 0.7);
  const maxP = Math.log10(Math.max(...prices) * 1.4);
  const scores = models.map((m) => m.sodaScore);
  const minS = Math.floor(Math.min(...scores) / 5) * 5 - 5;
  const maxS = Math.ceil(Math.max(...scores) / 5) * 5 + 5;

  const x = (p: number) => pad.l + ((Math.log10(p) - minP) / (maxP - minP)) * (W - pad.l - pad.r);
  const y = (s: number) => H - pad.b - ((s - minS) / (maxS - minS)) * (H - pad.t - pad.b);

  const xTicks = [0.1, 0.3, 1, 3, 10, 30].filter((t) => Math.log10(t) >= minP && Math.log10(t) <= maxP);
  const yTicks: number[] = [];
  for (let s = minS; s <= maxS; s += 5) yTicks.push(s);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Scatter plot of Soda Score versus price per million tokens">
      {yTicks.map((t) => (
        <g key={`y${t}`}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="fill-slate-400 text-[11px] font-mono">
            {t}
          </text>
        </g>
      ))}
      {xTicks.map((t) => (
        <g key={`x${t}`}>
          <line x1={x(t)} x2={x(t)} y1={pad.t} y2={H - pad.b} stroke="#f1f5f9" />
          <text x={x(t)} y={H - pad.b + 18} textAnchor="middle" className="fill-slate-400 text-[11px] font-mono">
            ${t}
          </text>
        </g>
      ))}
      <text x={(W + pad.l) / 2} y={H - 6} textAnchor="middle" className="fill-slate-500 text-[11px]">
        Blended price, USD per 1M tokens (log scale) →
      </text>
      <text transform={`translate(14 ${(H - pad.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-slate-500 text-[11px]">
        Soda Score →
      </text>
      {models.map((m) => (
        <g key={m.id}>
          <circle
            cx={x(m.blendedPrice)}
            cy={y(m.sodaScore)}
            r={7}
            className={m.open ? "fill-emerald-500/80 stroke-emerald-700" : "fill-soda-500/80 stroke-soda-700"}
          >
            <title>{`${m.name} (${m.provider}): ${m.sodaScore.toFixed(1)} @ $${m.blendedPrice.toFixed(2)}`}</title>
          </circle>
          <text x={x(m.blendedPrice) + 10} y={y(m.sodaScore) + 4} className="fill-slate-600 text-[10px]">
            {m.name}
          </text>
        </g>
      ))}
    </svg>
  );
}
