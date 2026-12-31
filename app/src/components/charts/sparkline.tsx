import { cn } from "@/lib/utils.ts";

/** A small line without axes, for a tile or a row. Only to give an idea, so a screen reader does not hear it. */
export function Sparkline({ values, color = "var(--primary)", className }: { values: readonly string[]; color?: string; className?: string }) {
  if (values.length < 2) return null;
  const amounts = values.map(Number);
  const low = Math.min(...amounts);
  const span = Math.max(...amounts) - low || 1;
  const points = amounts.map((amount, i) => `${((i / (amounts.length - 1)) * 100).toFixed(2)},${(27 - ((amount - low) / span) * 24).toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden className={cn("h-8 w-full overflow-visible", className)}>
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
