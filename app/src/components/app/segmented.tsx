"use client";
import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/utils.ts";

const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The arrows in a group of `role="radio"`: they go to the next option and choose it. */
export function moveRadio(event: KeyboardEvent<HTMLElement>) {
  const step = STEPS[event.key];
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const at = radios.indexOf(event.target as HTMLElement);
  if (!step || at < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const next = radios[(at + step + radios.length) % radios.length]!;
  next.focus();
  next.click();
}

export type Option<Value> = { value: Value; label: ReactNode; title?: string };

/** One choice among a few, as a row of buttons. With `wrap` it goes on more lines when there is no room, otherwise it scrolls. */
export function Segmented<Value extends string | number | null>({ value, options, onChange, label, wrap = false, className }: {
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
  label: string;
  wrap?: boolean;
  className?: string;
}) {
  // Tab stops once: on the chosen option, or on the first one when none is chosen.
  const stop = options.some((option) => option.value === value) ? value : options[0]?.value;
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={moveRadio}
      className={cn("inline-flex max-w-full gap-0.5 rounded-lg bg-muted p-0.5", wrap ? "flex-wrap" : "overflow-x-auto [scrollbar-width:none]", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === stop ? 0 : -1}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            option.value === value && "bg-card text-foreground shadow-sm dark:bg-accent",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
