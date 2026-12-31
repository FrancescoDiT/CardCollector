"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { Bone, widthOf } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { MAX_VALUES, options, type FilterGroup, type FilterName, type Filters } from "@/contracts/cards.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { Game } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useLive } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { useLabels, type Label } from "./labels.tsx";
import { useScreen } from "./screen.ts";

export type Group = z.output<typeof FilterGroup>;
/** "Has free copies" is with the collections. */
export const filtersOf = (group: Group): FilterName[] => (group === "collections" ? ["free", "collections"] : [group]);
export const countOf = (group: Group, filters: Filters) => filtersOf(group).reduce((sum, name) => sum + (name === "free" ? Number(filters.free) : filters[name].length), 0);

type ListFilter = Exclude<FilterName, "query" | "free">;
type Row = { filter: ListFilter | "free"; value: string; label: Label; cards: number };
type Section = { filter: ListFilter | "free"; game?: z.output<typeof Game>; rows: Row[] };

/** The other values of a filter, with this one or without it. */
export function toggled(filters: Filters, filter: ListFilter | "free", value: string): Partial<Filters> {
  if (filter === "free") return { free: !filters.free };
  const list: readonly string[] = filters[filter];
  return { [filter]: list.includes(value) ? list.filter((one) => one !== value) : [...list, value].slice(0, MAX_VALUES) };
}

/** The choices of a group, each one with the number of cards behind it. They are read while they are on the screen. */
export function FilterOptions({ group }: { group: Group }) {
  const t = useT("cards");
  const games = useT("common.game");
  const { question: { filters, game } } = useScreen();
  const { data, old, error, again } = useLive(options, { filters, game, groups: [group] });
  const sections = useSections(data, group, game === null);
  if (error && !data) return <div className="px-2"><Failed code={error.code} again={again} /></div>;
  if (!data) return <Waiting><OptionBones /></Waiting>;
  return (
    <div data-old={old || undefined}>
      {sections.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("noOptions")}</p>}
      {sections.map(({ filter, game: of, rows }, i) => (
        <div key={`${filter} ${of}`} role="group" aria-label={of ? games(of) : t(`filter.${filter}`)} className={cn(i > 0 && "mt-1.5 border-t pt-1.5")}>
          {of && <p className="flex items-center gap-2 px-2 pt-1 pb-1.5 text-xs text-muted-foreground"><GameMark game={of} className="size-3.5" />{games(of)}</p>}
          {rows.map((row) => <Option key={row.value} row={row} />)}
        </div>
      ))}
    </div>
  );
}

function Option({ row: { filter, value, label, cards } }: { row: Row }) {
  const { integer } = useFormat();
  const { list: { filters }, filter: choose } = useScreen();
  const chosen: readonly string[] = filter === "free" ? (filters.free ? [value] : []) : filters[filter];
  const checked = chosen.includes(value);
  const off = !checked && (cards === 0 || chosen.length >= MAX_VALUES);
  return (
    <label className={cn("flex min-h-9 items-center gap-2.5 rounded-md px-2 text-sm md:min-h-8", off ? "text-muted-foreground opacity-60" : "cursor-pointer hover:bg-accent")}>
      <Checkbox checked={checked} disabled={off} onCheckedChange={() => choose((now) => toggled(now, filter, value))} />
      {/* The heading already says the game of a rarity. */}
      {filter !== "rarities" && label.mark}
      <span className="min-w-0 flex-1 truncate">{label.shown ?? label.text}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{integer(cards)}</span>
    </label>
  );
}

/** The choices in reading order, one part for each game where it helps. */
function useSections(data: OutputOf<typeof options> | null, group: Group, everyGame: boolean): Section[] {
  const { of } = useLabels();
  if (!data) return [];
  const one = (filter: Section["filter"], rows: Omit<Row, "filter">[]): Section[] => (rows.length > 0 ? [{ filter, rows: rows.map((row) => ({ ...row, filter })) }] : []);
  const byGame = <Item extends { game: z.output<typeof Game> }>(filter: Section["filter"], items: readonly Item[], row: (item: Item) => Omit<Row, "filter">): Section[] =>
    everyGame ? Game.options.flatMap((game) => one(filter, items.filter((item) => item.game === game).map(row)).map((section) => ({ ...section, game }))) : one(filter, items.map(row));
  const { sets, collections, places, languages, rarities, conditions, finishes } = data;
  switch (group) {
    case "sets": return byGame("sets", sets ?? [], (set) => ({ value: set.setId, label: of.set(set), cards: set.cards }));
    case "rarities": return byGame("rarities", rarities ?? [], (rarity) => ({ value: rarity.rarityId, label: of.rarity(rarity), cards: rarity.cards }));
    case "languages": return one("languages", (languages ?? []).map(({ lang, cards }) => ({ value: lang, label: of.language(lang), cards })));
    case "conditions": return one("conditions", (conditions ?? []).map(({ condition, cards }) => ({ value: condition, label: of.condition(condition), cards })));
    case "finishes": return one("finishes", (finishes ?? []).map(({ finish, edition, cards }) => ({ value: `${finish}-${edition}`, label: of.finish(finish, edition), cards })));
    case "places":
      return places ? one("places", [{ value: "none", label: of.noPlace, cards: places.none }, ...places.items.map((place) => ({ value: place.placeId, label: of.place(place), cards: place.cards }))]) : [];
    case "collections":
      return collections ? [
        ...one("free", [{ value: "true", label: of.free, cards: collections.free }]),
        ...one("collections", [{ value: "none", label: of.noCollection, cards: collections.none }, ...collections.items.map((item) => ({ value: item.collectionId, label: of.collection(item), cards: item.cards }))]),
      ] : [];
  }
}

const OptionBones = (): ReactNode => Array.from({ length: 5 }, (_, i) => (
  <div key={i} aria-hidden className="flex min-h-9 items-center gap-2.5 px-2 md:min-h-8">
    <Bone className="size-4 rounded-[4px]" />
    <span className="flex-1"><Bone className="h-3.5" style={{ width: widthOf(i) }} /></span>
    <Bone className="h-3 w-5" />
  </div>
));
