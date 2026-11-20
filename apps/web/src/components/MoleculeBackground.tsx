/**
 * Fixed full-viewport background: a 3D render of sodium bicarbonate (Na⁺ + HCO₃⁻), driven by
 * CSS `--molecule` so light/dark overrides switch immediately.
 */
export default function MoleculeBackground({ variant = "subtle" }: { variant?: "vivid" | "subtle" }) {
  return <div aria-hidden className={`molecule-bg molecule-bg--${variant}`} />;
}
