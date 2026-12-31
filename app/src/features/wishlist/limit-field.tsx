"use client";
import { PencilIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useMoney } from "@/components/app/amount.tsx";
import { MoneyInput } from "@/components/app/fields.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Button } from "@/components/ui/button";
import type { change } from "@/contracts/wishes.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { amountText, moneyFrom, typedAgain, typedFrom } from "@/lib/typed-money.ts";
import { cn } from "@/lib/utils.ts";
import { isLimit, sameMoney, type Money } from "./limits.ts";
import { TypedPrice } from "./typed-price.tsx";
import { useWishName, type Wish } from "./wish-name.ts";

type Limit = { wish: Wish; onChange: Action<typeof change> };

/** The most to pay for a wish. A click opens the field, Enter or leaving it saves, Escape goes back. */
export function LimitField({ wish, onChange }: Limit) {
  const t = useT("wishlist.limit");
  const { hidden } = useMoney();
  const name = useWishName(wish);
  const [state, setState] = useState<"closed" | "open" | "left">("closed");
  const [ahead, setAhead] = useState<Money | null>(null);
  const send = useSender(onChange);
  const [save, saving] = useOnce(async (limit: Money | null) => {
    setAhead(limit);
    const answer = await send({ wishId: wish.wishId, limit });
    if (!answer.ok) sayRefused(answer.error);
    return answer;
  }, useBlock());
  const { limit } = wish;
  // Until the list has the new limit it is written as it was typed.
  const shown = saving ? ahead && { typed: ahead, amount: null } : limit;
  const text = shown ? <TypedPrice value={shown} /> : t("none");

  if (hidden) return <span>{text}</span>;
  if (state === "open") {
    return (
      <LimitInput
        limit={limit?.typed ?? null}
        name={name}
        onDone={(next, byKey) => {
          setState(byKey ? "left" : "closed");
          if (next !== undefined && !sameMoney(next, limit?.typed ?? null)) void save(next);
        }}
      />
    );
  }
  return (
    <Button
      variant="ghost"
      size="xs"
      autoFocus={state === "left"} // the field that had the keyboard has just gone
      className="-mr-2 text-foreground tabular-nums"
      title={t("change", { name })}
      aria-disabled={saving || undefined}
      onClick={() => { if (!saving) setState("open"); }}
    >
      <span className="sr-only">{t("change", { name })}, </span>
      {text}
      <PencilIcon className="text-muted-foreground" />
    </Button>
  );
}

/** `onDone` gets what to save, or undefined after Escape, and whether a key closed the field. */
function LimitInput({ limit, name, onDone }: { limit: Money | null; name: string; onDone: (limit: Money | null | undefined, byKey: boolean) => void }) {
  const t = useT("wishlist.limit");
  const id = useId();
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const [field, setField] = useState(() => typedFrom(limit, currency, language));
  const [wrong, setWrong] = useState(false);
  const closed = useRef(false); // a field that goes away loses the focus too, and that must not save again
  useEffect(() => {
    const input = document.getElementById(id) as HTMLInputElement;
    input.focus();
    input.select();
  }, [id]);
  const close = (next: Money | null | undefined, byKey: boolean) => {
    closed.current = true;
    onDone(next, byKey);
  };
  const save = (byKey: boolean) => {
    if (closed.current) return;
    const next = moneyFrom(field);
    if (field.text.trim() === "") return close(null, byKey); // an empty field takes the limit away
    if (next === null || !isLimit(next)) return setWrong(true);
    close(next, byKey);
  };
  return (
    <div
      className={cn("[&_[data-slot=input-group]]:h-6", wrong ? "w-full" : "w-21")}
      onBlur={() => save(false)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault(); // the button takes the focus back at once, and the same key would press it
        if (event.key === "Enter") save(true);
        else close(undefined, true);
      }}
    >
      <label htmlFor={id} className="sr-only">{t("label", { name })}</label>
      <MoneyInput id={id} value={field.text} currency={field.currency} wrong={wrong} onChange={(text) => { setField(typedAgain(field, text, currency)); setWrong(false); }} />
      {wrong && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-destructive">{t("wrong", { example: amountText("3.50", language) })}</p>}
    </div>
  );
}
