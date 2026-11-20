/**
 * Easter egg revealed in dark mode (via CSS `.dark-only`): explains the O.T. Genasis "CoCo" meme.
 */
export default function BakingSodaMeme({ className = "" }: { className?: string }) {
  return (
    <aside
      aria-label="The Baking Soda meme"
      className={`dark-only rounded-[10px] bg-card p-4 text-sm shadow-border ${className}`}
    >
      <p className="font-semibold text-accent">Dark mode: the Baking Soda meme</p>
      <p className="mt-1.5 text-muted">
        In light mode, baking soda is plain sodium bicarbonate (NaHCO₃). In dark mode, it&apos;s the meme.
      </p>
      <p className="mt-1.5 text-muted">
        In 2014, O.T. Genasis released &ldquo;CoCo,&rdquo; a track about cooking crack cocaine with the shouted hook
        &ldquo;Baking soda! I got baking soda!&rdquo; The dead-serious delivery and step-by-step whipping lyrics turned
        the line into a lasting meme across Vine loops, remixes, and jokes about ordinary kitchen baking.
      </p>
    </aside>
  );
}
