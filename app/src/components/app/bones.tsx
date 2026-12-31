// The shapes that take the place of what is still loading. They have its size, so nothing moves when it arrives (docs/frontend/06-loading.md). Give them to
// `Later` as `fallback`, or put `Waiting` around them. The one of a block is written beside the block, in the same feature.
import { Fragment, type CSSProperties } from "react";
import { cn } from "@/lib/utils.ts";

/** Every card has this ratio: 63 by 88 mm. The ones of Yu-Gi-Oh! are 59 by 86, but one ratio keeps a grid in line. */
export const CARD_RATIO = "63 / 88";
export const CARD_CORNERS = "4.6% / 3.3%";

/** One shape, with the size of what it stands for. */
export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={cn("bone block rounded-md", className)} style={style} />;
}

/** A number or a few words inside a line, as tall as the text around it. */
export function WordBone({ chars = 8, className }: { chars?: number; className?: string }) {
  return <span aria-hidden className={cn("bone inline-block h-[0.8em] max-w-full rounded-[0.25em] align-baseline", className)} style={{ width: `${chars}ch` }} />;
}

/** A text whose words are known: one shape for each, so the lines break in the same places. */
export function WordsBone({ text }: { text: string }) {
  return text.split(" ").map((word, i) => <Fragment key={i}><WordBone chars={word.length * 0.8} /> </Fragment>);
}

const WIDTHS = ["92%", "78%", "86%", "64%", "81%"];
export const widthOf = (row: number) => WIDTHS[row % WIDTHS.length]!;

export function TextBones({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-2.5", className)}>
      {Array.from({ length: lines }, (_, i) => <Bone key={i} className="h-3" style={{ width: lines > 1 && i === lines - 1 ? "46%" : widthOf(i) }} />)}
    </div>
  );
}

/** The picture of a card. */
export function CardBone({ className }: { className?: string }) {
  return <Bone className={cn("w-full", className)} style={{ aspectRatio: CARD_RATIO, borderRadius: CARD_CORNERS }} />;
}

/** The rows of a list or of a table. With `picture` each one starts with a small card. */
export function RowBones({ rows = 6, columns = 3, picture = false, className }: { rows?: number; columns?: number; picture?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-col divide-y", className)}>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-4 py-2.5">
          {picture && <CardBone className="w-8 shrink-0" />}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Bone className="h-3.5" style={{ width: `calc(${widthOf(row)} * 0.7)` }} />
            {picture && <Bone className="h-3 w-1/3" />}
          </div>
          {Array.from({ length: columns - 1 }, (_, column) => <Bone key={column} className={cn("h-3.5 w-14 shrink-0", column < columns - 2 && "max-sm:hidden")} />)}
        </div>
      ))}
    </div>
  );
}

const COLUMNS = [38, 62, 47, 80, 55, 71, 34, 90, 66, 52, 76, 44];

/** A chart: its lines, with columns or one flat band. Never a curve, which would be read as data. `ranked` is a list of bars. */
export function ChartBones({ kind = "area", height, className }: { kind?: "area" | "columns" | "ranked"; height: number; className?: string }) {
  if (kind === "ranked") {
    return (
      <div aria-hidden className={cn("flex flex-col justify-between", className)} style={{ height }}>
        {Array.from({ length: Math.max(3, Math.floor(height / 40)) }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Bone className="h-3 w-20 shrink-0" />
            <Bone className="h-3.5" style={{ width: `${70 - i * 7}%` }} />
          </div>
        ))}
      </div>
    );
  }
  const axis = kind === "columns" ? "2.25rem" : "4rem"; // as in the real charts: an amount needs more room than a count
  return (
    <div aria-hidden className={cn("relative flex items-end gap-2 pb-6", className)} style={{ height, paddingLeft: axis }}>
      {[0, 1, 2, 3].map((line) => <span key={line} className="absolute right-0 border-t" style={{ left: axis, bottom: `calc(1.5rem + (100% - 1.5rem) * ${line / 4})` }} />)}
      {[0, 1, 2].map((line) => (
        <Bone key={line} className="absolute left-0 h-2.5" style={{ width: `calc(${axis} - 0.75rem)`, bottom: `calc(1.2rem + (100% - 1.5rem) * ${line / 4})` }} />
      ))}
      {kind === "columns"
        ? COLUMNS.map((tall, i) => <Bone key={i} className="relative max-w-6 flex-1 rounded-b-none" style={{ height: `${tall}%` }} />)
        : <Bone className="relative h-1/2 flex-1 rounded-b-none" />}
    </div>
  );
}
