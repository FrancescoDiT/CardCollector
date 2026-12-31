import type { ReactNode } from "react";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { cn } from "@/lib/utils.ts";

const LIST = "flex flex-col gap-2.5";
const ROW = "grid grid-cols-[minmax(5rem,9rem)_1fr_auto] items-center gap-3 text-sm";

/** A ranking: the name, the bar and one number. `value` is only the length of the bar, `text` is what is written. */
export function RankedBars({ rows, className }: { rows: readonly { key: string; label: ReactNode; value: number; text: ReactNode; color?: string }[]; className?: string }) {
  const largest = Math.max(1e-9, ...rows.map(({ value }) => value));
  return (
    <ul className={cn(LIST, className)}>
      {rows.map(({ key, label, value, text, color = "var(--primary)" }) => (
        <li key={key} className={ROW}>
          <span className="truncate">{label}</span>
          <span aria-hidden className="h-3"><span className="block h-full min-w-0.5 rounded-r-[4px]" style={{ width: `${(value / largest) * 100}%`, background: color }} /></span>
          <span className="text-right tabular-nums">{text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Its placeholder. Every bar is the same, so none can be read as a value. */
export function RankedBones({ rows, className }: { rows: number; className?: string }) {
  return (
    <ul aria-hidden className={cn(LIST, className)}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className={ROW}>
          <span><WordBone chars={10} /></span>
          <Bone className="h-3 rounded-l-none rounded-r-[4px]" />
          <span><WordBone chars={4} /></span>
        </li>
      ))}
    </ul>
  );
}

/** A part of a whole, from 0 to 1. The number is written beside it. */
export function Meter({ ratio, color = "var(--primary)", label, className }: { ratio: number; color?: string; label: string; className?: string }) {
  const percent = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className={cn("h-1.5 w-full overflow-hidden rounded-full", className)}
      style={{ background: `color-mix(in oklab, ${color} 22%, transparent)` }}
    >
      <div className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${percent}%`, background: color }} />
    </div>
  );
}

/** One whole in its parts, without a text inside: beside it there is a legend with the numbers. */
export function SplitBar({ parts, label, className }: { parts: readonly { key: string; value: number; color: string }[]; label: string; className?: string }) {
  return (
    <div role="img" aria-label={label} className={cn("flex h-2 w-full gap-0.5 overflow-hidden rounded-full", className)}>
      {parts.map(({ key, value, color }) => value > 0 && <span key={key} style={{ flexGrow: value, flexBasis: 0, background: color }} />)}
    </div>
  );
}
