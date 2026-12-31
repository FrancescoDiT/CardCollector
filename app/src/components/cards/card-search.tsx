"use client";
// The search that picks a card of the whole catalogue, owned or not. One for every form that asks for a card.
import { Command as CommandPrimitive } from "cmdk";
import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { z } from "zod";
import { useMoney } from "@/components/app/amount.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Name } from "@/components/app/name.tsx";
import { Button } from "@/components/ui/button";
import { Command, CommandItem, CommandList } from "@/components/ui/command";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { search, type FoundCard } from "@/contracts/catalogue.ts";
import type { CollectionId } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { useGame, type Scope } from "@/lib/game.ts";
import { useTyped } from "@/lib/typed.ts";
import { cn } from "@/lib/utils.ts";
import { CardArt } from "./card-art.tsx";
import { CodeLine } from "./code-line.tsx";

export type Found = z.output<typeof FoundCard>;

/** A code that exists, to show how one is written. */
export const codeExample = (game: Scope) => ({ yugioh: "LOB-005", pokemon: "MEW 199", magic: "HOB 247" })[game ?? "yugioh"];

/**
 * `<CardSearch onChoose={setCard} className="max-h-[26rem]" />`. The arrows move in the list and Enter chooses, always among the cards of the words that are in
 * the field. `collectionId` keeps only the cards that a collection takes. `note` is a short word beside a card, and `className` has the height of the list.
 * It takes the keyboard when it appears, except after a finger, because the keyboard of a phone would cover the page. With `inWindow` it does so one frame later:
 * the window first notes the button that opened it, to give the keyboard back to it.
 */
export function CardSearch({ onChoose, note, collectionId = null, inWindow = false, className }: {
  onChoose: (card: Found) => void;
  note?: (card: Found) => string | null;
  collectionId?: z.output<typeof CollectionId> | null;
  inWindow?: boolean;
  className?: string;
}) {
  const t = useT("cardSearch");
  const { integer } = useFormat();
  const scope = useGame();
  const [everywhere, setEverywhere] = useState<Scope>(null); // the game that this search has left, until another one is chosen
  const game = everywhere === scope ? null : scope;
  const [active, setActive] = useState("");
  const field = useTyped(
    search,
    (text) => (text.trim() ? { query: text.trim(), game, collectionId } : null),
    (answer) => {
      const items = answer.ok ? answer.data.items : [];
      const card = items.find(({ printingId }) => printingId === active) ?? items[0];
      if (card) onChoose(card);
    },
  );
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!inWindow || pressedWithFinger()) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [inWindow]);
  const { data, error, old, again } = field.live;
  const items = data?.items ?? [];
  // Enter always chooses something: the first card until the arrows move.
  const current = items.some(({ printingId }) => printingId === active) ? active : (items[0]?.printingId ?? "");
  const words = field.text.trim();

  return (
    <Command shouldFilter={false} vimBindings={false} value={current} onValueChange={setActive} label={t("label")} className="h-auto min-w-0 overflow-visible rounded-none! bg-transparent p-0">
      <InputGroup className="h-10">
        <CommandPrimitive.Input
          data-slot="input-group-control"
          ref={input}
          autoFocus={!inWindow && !pressedWithFinger()}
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
      ) : data && words ? (
        <div data-old={old || field.waiting || undefined} aria-busy={old || field.waiting || undefined} className="later">
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            {data.total === 0 ? field.right && t("none", { query: words }) : data.total > items.length ? t("first", { n: integer(data.total), shown: integer(items.length) }) : t("count", { n: data.total })}
          </p>
          {data.total === 0 && <p className="mt-1 text-xs text-muted-foreground">{t("noneHint", { example: codeExample(game) })}</p>}
          <CommandList label={t("results")} className={cn("-mx-2 mt-1", className)}>
            {items.map((card) => <FoundRow key={card.printingId} card={card} note={note?.(card)} onSelect={() => onChoose(card)} />)}
          </CommandList>
          {data.elsewhere > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {t("elsewhere", { n: data.elsewhere })}
              <Button type="button" variant="outline" size="xs" onClick={() => setEverywhere(scope)}>{t("everywhere")}</Button>
            </p>
          )}
        </div>
      ) : (
        <>
          {words && <Waiting><FoundBones className={className} /></Waiting>}
          <CommandList label={t("results")} /> {/* the field points to its list, so it is there from the start */}
        </>
      )}
    </Command>
  );
}

/** One card of a search. `withArtist` is for a search that looks at the artist too, and `children` go at the end of the row. */
export function FoundRow({ card, note, withArtist = false, onSelect, children }: { card: Found; note?: string | null; withArtist?: boolean; onSelect: () => void; children?: ReactNode }) {
  const t = useT("cardSearch");
  const none = useT("common.price")("none");
  const { integer } = useFormat();
  const { full } = useMoney();
  const { printingId, name, otherName, rarity, artist, lowest, manyVersions, copies } = card;
  const marks = [note, copies > 0 && t("owned", { n: integer(copies) })].filter(Boolean);
  return (
    <CommandItem value={printingId} onSelect={onSelect} className="cursor-pointer gap-3 rounded-md [&>svg:last-child]:hidden">
      <CardArt card={card} size="small" className="w-10 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-medium"><Name of={name} /></span>
          {otherName && <span className="hidden truncate text-xs text-muted-foreground sm:inline"><Name of={otherName} /></span>}
        </span>
        <CodeLine card={card} className="flex-nowrap">{rarity && <span className="truncate">{rarity.name}</span>}{withArtist && artist && <span className="truncate max-sm:hidden">{artist}</span>}</CodeLine>
      </span>
      <span className="shrink-0 text-right">
        <span className={cn("block text-sm tabular-nums", lowest === null && "text-muted-foreground")}>
          {lowest === null ? none : manyVersions ? t("from", { price: full(lowest) }) : full(lowest)}
        </span>
        {marks.length > 0 && <span className="block text-xs text-muted-foreground">{marks.join(" · ")}</span>}
      </span>
      {children}
    </CommandItem>
  );
}

export function FoundBones({ className }: { className?: string }) {
  return (
    <div aria-hidden>
      <Bone className="mt-3.5 h-3 w-24" />
      <ul className={cn("mt-1.5 overflow-hidden", className)}>
        {[0, 1, 2, 3, 4].map((row) => (
          <li key={row} className="flex items-center gap-3 py-1.5">
            <CardBone className="w-10 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <Bone className="h-3.5" style={{ width: `calc(${widthOf(row)} * 0.6)` }} />
              <Bone className="h-3 w-1/3" />
            </span>
            <Bone className="h-3.5 w-14 shrink-0" />
          </li>
        ))}
      </ul>
    </div>
  );
}
