"use client";
// The small fields of the forms about a copy: how many, one of a list, an amount. The label and the sentences around them are `FormField`.
import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Currency } from "@/contracts/values.ts";
import { useLanguage } from "@/i18n/use-t.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { amountText } from "@/lib/typed-money.ts";
import { cn } from "@/lib/utils.ts";

type FieldProps = {
  /** Of the control. Without it the label is only a text: a group of buttons has its own `aria-label`. */
  id?: string;
  label: string;
  hint?: ReactNode;
  /** What is wrong. It takes the place of the hint, and the control names it with `aria-describedby={`${id}-error`}`. */
  error?: string | null;
  className?: string;
  children: ReactNode;
};
/** A small grey label over its control, for a form with many short fields. A form with one field for each line has `TextField` (form.tsx). */
export function FormField({ id, label, hint, error, className, children }: FieldProps) {
  return (
    <div className={cn("flex min-w-0 flex-col items-start gap-1.5", className)}>
      {id ? <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label> : <span className="text-xs font-medium text-muted-foreground">{label}</span>}
      {children}
      {error ? <p id={id && `${id}-error`} role="alert" className="text-xs text-destructive">{error}</p> : hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** One of a list that is too long for `Segmented`. */
export function PickOne<Value extends string>({ id, label, value, options, onChange, className }: {
  id?: string;
  /** Only where there is no `FormField` around it. */
  label?: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
  className?: string;
}) {
  return (
    <Select modal={false} items={options} value={value} onValueChange={(next) => { if (next !== null) onChange(next); }}>
      <SelectTrigger id={id} aria-label={label} className={cn("w-full min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate", className)}><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="w-auto max-w-(--available-width) min-w-(--anchor-width)">
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** Minus, a number that can be written too, and plus. While the number is being written it can be empty, and then it is 0. A button that reaches the limit keeps the focus. */
export function Stepper({ id, value, min = 1, max = 9999, onChange, labels, autoFocus }: {
  id: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  labels: { less: string; more: string };
  autoFocus?: boolean;
}) {
  const step = (label: string, by: number, icon: ReactNode) => {
    const next = value + by;
    const off = next < min || next > max;
    return <Button type="button" variant="outline" size="icon" aria-label={label} title={label} aria-disabled={off || undefined} onClick={() => { if (!off) onChange(next); }}>{icon}</Button>;
  };
  return (
    <span className="inline-flex items-center gap-1">
      {step(labels.less, -1, <MinusIcon />)}
      <Input
        id={id}
        autoFocus={autoFocus && !pressedWithFinger()}
        inputMode="numeric"
        autoComplete="off"
        value={value || ""}
        onFocus={(event) => event.target.select()}
        onChange={(event) => onChange(Math.min(max, Number(event.target.value.replace(/\D/g, "").slice(0, 6))))}
        className="w-14 text-center tabular-nums"
      />
      {step(labels.more, 1, <PlusIcon />)}
    </span>
  );
}

/** An amount as it is typed, with the sign of its currency. `amountFrom` reads it. */
export function MoneyInput({ id, value, currency, wrong, onChange }: { id: string; value: string; currency: z.output<typeof Currency>; wrong: boolean; onChange: (text: string) => void }) {
  return (
    <InputGroup>
      <InputGroupInput
        id={id}
        inputMode="decimal"
        autoComplete="off"
        maxLength={20}
        placeholder={amountText("0.00", useLanguage())}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-error` : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <InputGroupAddon align="inline-end">{currency === "EUR" ? "€" : "$"}</InputGroupAddon>
    </InputGroup>
  );
}
