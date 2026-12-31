import type { ReactNode } from "react";

/** For two or more series: the colour, then the name in the colour of the text. */
export function Legend({ items }: { items: readonly { label: string; color: string; value?: ReactNode }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map(({ label, color, value }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />
          {label}
          {value !== undefined && <span className="font-medium text-foreground tabular-nums">{value}</span>}
        </li>
      ))}
    </ul>
  );
}
