"use client";
// The search of the window: a result goes in the set or out of it, and the words stay as they are.
import { Command as CommandPrimitive } from "cmdk";
import { CheckIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { codeExample, FoundBones, FoundRow, type Found } from "@/components/cards/card-search.tsx";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandList } from "@/components/ui/command";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { ALL_AT_ONCE, cards as cardsContract, searchForSet } from "@/contracts/catalogue.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { read } from "@/lib/calls.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { useGame } from "@/lib/game.ts";
import { useTyped } from "@/lib/typed.ts";
import { cn } from "@/lib/utils.ts";
import type { Card } from "./card-list.ts";

export function CardSearch({ input, chosen, onToggle, onAdd, onRemove, onWait }: {
  input: RefObject<HTMLInputElement | null>;
  chosen: readonly Card[];
  onToggle: (card: Card) => void;
  onAdd: (cards: readonly Card[]) => void;
  onRemove: (printingIds: readonly string[]) => void;
  /** Cards that were asked for are on their way to the set. */
  onWait: (waits: boolean) => void;
}) {
  const t = useT("customSets.search");
  const words = useT("cardSearch");
  const { integer } = useFormat();
  const game = useGame();
  const [active, setActive] = useState("");
  const inside = useMemo(() => new Set<string>(chosen.map(({ printingId }) => printingId)), [chosen]);
  /** The next word takes the place of this one. */
  const ready = () => { if (document.activeElement === input.current) input.current?.select(); };
  const toggle = (card: Found) => { onToggle(card); ready(); };
  const field = useTyped(
    searchForSet,
    (text) => (text.trim() ? { query: text.trim(), game } : null),
    (answer) => {
      const found = answer.ok ? [...answer.data.items, ...(answer.data.around?.items ?? [])] : [];
      const card = found.find(({ printingId }) => printingId === active) ?? found[0];
      if (card) toggle(card);
    },
  );
  const { data, error, old, again } = field.live;
  const items = data?.items ?? [];
  const around = data?.around ?? null;
  const shown = [...items, ...(around?.items ?? [])];
  // Enter always chooses something: the first card until the arrows move.
  const current = shown.some(({ printingId }) => printingId === active) ? active : (shown[0]?.printingId ?? "");
  const query = field.text.trim();
  const rest = data?.all?.filter((printingId) => !inside.has(printingId)) ?? [];
  const wait = old || field.waiting || undefined;

  const [addAll, adding] = useOnce(async () => {
    ready(); // now, because the next word can be written before the cards are here
    const answer = await read(cardsContract, { printingIds: rest });
    if (answer?.ok) onAdd(answer.data.cards);
    else if (answer) sayRefused(answer.error);
  });
  const waits = adding || field.waiting;
  useEffect(() => onWait(waits), [onWait, waits]);

  // Other results are read from the first one.
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (results.current) results.current.scrollTop = 0; }, [data]);

  // With a mouse the field keeps the keyboard. A finger closes the one of the phone, which would cover the results.
  const stay = (event: MouseEvent) => {
    if (pressedWithFinger()) return;
    event.preventDefault();
    input.current?.focus();
  };

  const row = (card: Found) => {
    const isIn = inside.has(card.printingId);
    return (
      <FoundRow key={card.printingId} card={card} withArtist note={isIn ? t("in") : null} onSelect={() => toggle(card)}>
        <span
          aria-hidden
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors [&>svg]:size-3.5",
            isIn ? "border-primary bg-primary text-primary-foreground [&>svg]:text-primary-foreground" : "bg-card text-muted-foreground",
          )}
        >
          {isIn ? <CheckIcon /> : <PlusIcon />}
        </span>
      </FoundRow>
    );
  };

  return (
    <Command shouldFilter={false} value={current} onValueChange={setActive} label={t("label")} className="h-auto min-h-0 flex-1 overflow-visible rounded-none! bg-transparent p-0">
      <InputGroup className="h-10 shrink-0">
        <CommandPrimitive.Input
          ref={input}
          data-slot="input-group-control"
          maxLength={100}
          value={field.text}
          onValueChange={(next) => { field.type(next); setActive(""); }}
          onKeyDown={(event) => {
            if (event.key === "Escape") return field.stop();
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault(); // the list below would choose by itself, also when it is still the one of the word before
            if (!event.repeat) void field.enter();
          }}
          placeholder={t("placeholder")}
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-base outline-hidden placeholder:text-muted-foreground md:text-sm"
        />
        <InputGroupAddon><SearchIcon /></InputGroupAddon>
      </InputGroup>
      {error ? (
        <div className="mt-3"><Failed code={error.code} again={again} /></div>
      ) : data && query ? (
        <div data-old={wait} aria-busy={wait} className="later flex min-h-0 flex-1 flex-col">
          <div className="mt-2 flex min-h-7 shrink-0 items-center justify-between gap-3">
            <p role="status" className="text-xs text-muted-foreground">
              {data.total === 0 ? field.right && words("none", { query }) : data.total > items.length ? words("first", { n: integer(data.total), shown: integer(items.length) }) : words("count", { n: data.total })}
            </p>
            {data.all && data.all.length > 1 && (
              // The list hears Enter wherever it is pressed, and would take the key from the button.
              <span onKeyDown={(event) => event.stopPropagation()} onMouseDown={stay} className="shrink-0">
                <Button variant="outline" size="sm" aria-disabled={adding || undefined} onClick={() => { if (rest.length > 0) return void addAll(); onRemove(data.all!); ready(); }}>
                  {rest.length === 0 ? t("none", { n: integer(data.all.length) }) : rest.length < data.all.length ? t("rest", { n: rest.length }) : t("all", { n: integer(rest.length) })}
                </Button>
              </span>
            )}
          </div>
          {data.total === 0 && <p className="mt-1 text-xs text-muted-foreground">{words("noneHint", { example: codeExample(game) })}</p>}
          {data.all === null && <p className="mt-1 text-xs text-muted-foreground">{t("tooMany", { n: integer(ALL_AT_ONCE) })}</p>}
          <CommandList
            ref={results}
            label={words("results")}
            onMouseDown={stay}
            // The second click of a double click would take out the card that the first one has put in.
            onClickCapture={(event) => { if (event.detail > 1) event.stopPropagation(); }}
            className="-mx-2 mt-1 max-h-none min-h-0 flex-1 overscroll-contain pb-3"
          >
            {items.map(row)}
            {around && (
              <CommandGroup
                heading={around.total > around.items.length ? t("aroundFirst", { n: integer(around.total), shown: integer(around.items.length) }) : t("around", { n: around.total })}
                className="mt-2 border-t px-0 **:[[cmdk-group-heading]]:whitespace-normal"
              >
                {around.items.map(row)}
              </CommandGroup>
            )}
          </CommandList>
        </div>
      ) : (
        <>
          {query ? <Waiting><FoundBones className="min-h-0" /></Waiting> : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><SearchIcon /></EmptyMedia>
                <EmptyTitle>{t("start")}</EmptyTitle>
                <EmptyDescription>{t("startText")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <CommandList label={words("results")} className="max-h-none flex-none" /> {/* the field points to its list, so it is there from the start */}
        </>
      )}
    </Command>
  );
}
