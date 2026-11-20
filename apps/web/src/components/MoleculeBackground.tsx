/**
 * Fixed full-viewport background: a 3D render of sodium bicarbonate (Na⁺ + HCO₃⁻), with a light and
 * a dark variant. "vivid" leaves the molecule clear on the right; "subtle" washes it out behind data.
 */
export default function MoleculeBackground({ variant = "subtle" }: { variant?: "vivid" | "subtle" }) {
  return (
    <div aria-hidden className={`molecule-bg molecule-bg--${variant}`}>
      <picture>
        <source srcSet="/bg/nahco3-dark.jpg" media="(prefers-color-scheme: dark)" />
        <img src="/bg/nahco3-light.jpg" alt="" decoding="async" fetchPriority="low" />
      </picture>
    </div>
  );
}
