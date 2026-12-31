"use client";
// The copies of one kind inside a collection: the counter that sends each press, and what sends them all back.
import { MinusIcon, PlusIcon } from "lucide-react";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useBlock, useCounter } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { useScreen } from "./screen.ts";

/** Sends all the copies of some kinds back to the pool, with the message that can undo it. */
export function useTakeOut() {
  const t = useT("collections");
  const { collectionId, doors } = useScreen();
  const send = useSender(doors.onTakeOut);
  return async (name: string, holdingIds: readonly string[]) => {
    const answer = await send({ collectionId, cards: holdingIds.map((holdingId) => ({ holdingId, quantity: null })) });
    if (answer.ok) sayWithUndo(t("out", { name, n: answer.data.copies }), answer.changeId!);
    else sayRefused(answer.error);
    return answer;
  };
}

/** Puts a free copy in the place of a missing card. */
export function useFillPlace() {
  const t = useT("collections.goal");
  const { collectionId, doors } = useScreen();
  const send = useSender(doors.onPutIn);
  return async (name: string, holdingId: string) => {
    const answer = await send({ collectionId, cards: [{ holdingId, quantity: 1 }] });
    if (answer.ok) sayWithUndo(t("filled", { name }), answer.changeId!);
    else sayRefused(answer.error);
    return answer;
  };
}

type Kind = { holdingId: string; copies: number; free: number };
/** The number of copies of one kind, with a plus and a minus. The last copy goes out as "all of them", and its message can bring it back. */
export function useInside({ holdingId, copies, free }: Kind, name: string) {
  const t = useT("collections");
  const { collectionId, doors: { onPutIn, onTakeOut } } = useScreen();
  const { value, press } = useCounter(copies, useBlock());
  const less = async () => {
    const last = value === 1;
    const answer = await press(-1, onTakeOut, { collectionId, cards: [{ holdingId, quantity: last ? null : 1 }] });
    if (!answer.ok) sayRefused(answer.error);
    else if (last) sayWithUndo(t("out", { name, n: answer.data.copies }), answer.changeId!);
  };
  const more = async () => {
    const answer = await press(1, onPutIn, { collectionId, cards: [{ holdingId, quantity: 1 }], counter: true });
    if (!answer.ok) sayRefused(answer.error);
  };
  return { value, left: free - (value - copies), change: (by: 1 | -1) => void (by < 0 ? less() : more()) };
}

/** Minus, number, plus. A button that reaches its limit looks off and keeps the focus. */
export function Counter({ value, max, name, off = false, onChange }: { value: number; max: number; name: string; off?: boolean; onChange: (by: 1 | -1) => void }) {
  const t = useT("collections.counter");
  const { integer } = useFormat();
  const button = (label: string, by: 1 | -1, stops: boolean) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-disabled={stops || undefined}
      onClick={() => { if (!stops) onChange(by); }}
      className="aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent"
    >
      {by < 0 ? <MinusIcon /> : <PlusIcon />}
    </Button>
  );
  return (
    <div role="group" aria-label={t("label", { name })} className="inline-flex shrink-0 items-center rounded-lg border bg-background/50">
      {button(t("less", { name }), -1, off || value <= 0)}
      <span aria-live="polite" className={cn("min-w-7 text-center text-sm tabular-nums", value > 0 ? "font-semibold" : "text-muted-foreground")}>{integer(value)}</span>
      {button(t("more", { name }), 1, off || value >= max)}
    </div>
  );
}
