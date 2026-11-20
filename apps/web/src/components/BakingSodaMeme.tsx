/**
 * Easter egg revealed in dark mode (via CSS .dark-only): explains the baking soda meme.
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
        The &quot;baking soda&quot; meme—often heard as &quot;baking soda, I got baking soda&quot;—is used for comedic
        reactions to anticlimactic moments, bait-and-switch humor, or calling out something fake or underwhelming.
      </p>
    </aside>
  );
}
