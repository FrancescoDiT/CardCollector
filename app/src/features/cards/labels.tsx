"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { SetMark } from "@/components/cards/set-picture.tsx";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import { FilterName, type Filters } from "@/contracts/cards.ts";
import type { CollectionBrief } from "@/contracts/collections.ts";
import type { PlaceBrief } from "@/contracts/places.ts";
import type { CardLanguage, Condition, Edition, Finish, Game } from "@/contracts/values.ts";
import { CoverSwatch } from "@/features/collections/index.ts";
import { PlaceIcon } from "@/features/places/index.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Totals } from "./screen.ts";

export type Names = Totals["names"];
type Of<Schema extends z.ZodType> = z.output<Schema>;
/** What the screen writes for one choice of a filter. `shown` is there when `text` alone would lose the language of the name. */
export type Label = { text: string; mark?: ReactNode; shown?: ReactNode };
export const CollectionMark = ({ hue }: { hue: number }) => <CoverSwatch hue={hue} className="h-5 w-4 border-l-[3px]" />;

/** Drawn by the style, because the whole word is always next to it and a button is named by that one. */
const short = (letters: string) => <span aria-hidden data-letters={letters} className="collector-line min-w-6 text-xs font-semibold uppercase before:content-[attr(data-letters)]" />;

/** The words and the marks of the choices. The names of what is in the database come with every answer. */
export function useLabels() {
  const t = useT("cards");
  const words = useT("common");
  const language = useLanguage();
  const of = {
    set: (set: Of<typeof SetBrief>): Label => ({ text: set.name.text, shown: <Name of={set.name} />, mark: <SetMark set={set} className="size-4" /> }),
    collection: ({ name, hue }: Of<typeof CollectionBrief>): Label => ({ text: name, mark: <CollectionMark hue={hue} /> }),
    place: ({ name, kind }: Of<typeof PlaceBrief>): Label => ({ text: name, mark: <PlaceIcon kind={kind} /> }),
    language: (lang: Of<typeof CardLanguage>): Label => ({ text: words(`language.${lang}`), mark: short(lang.slice(0, 2)) }),
    rarity: ({ name, game }: { name: string; game: Of<typeof Game> }): Label => ({ text: name, mark: <GameMark game={game} className="size-3.5" /> }),
    condition: (condition: Of<typeof Condition>): Label => ({ text: words(`condition.${condition}`), mark: short(condition) }),
    finish: (finish: Of<typeof Finish>, edition: Of<typeof Edition>): Label => ({ text: versionWords({ finish, edition, detail: "", size: "standard" }, language) }),
    free: { text: t("hasFree") } as Label,
    noCollection: { text: t("noCollection") } as Label,
    noPlace: { text: t("noPlace") } as Label,
  };

  /** One choice of the filters, or null when nobody has read its name yet. */
  const labelOf = (filter: FilterName, value: string, names: Names): Label | null => {
    const named = <One,>(list: readonly One[], id: (one: One) => string, label: (one: One) => Label) => {
      const one = list.find((some) => id(some) === value);
      return one ? label(one) : null;
    };
    switch (filter) {
      case "query": return { text: `"${value}"` };
      case "free": return of.free;
      case "sets": return named(names.sets, ({ setId }) => setId, of.set);
      case "collections": return value === "none" ? of.noCollection : named(names.collections, ({ collectionId }) => collectionId, of.collection);
      case "places": return value === "none" ? of.noPlace : named(names.places, ({ placeId }) => placeId, of.place);
      case "rarities": return named(names.rarities, ({ rarityId }) => rarityId, of.rarity);
      case "languages": return of.language(value as Of<typeof CardLanguage>);
      case "conditions": return of.condition(value as Of<typeof Condition>);
      case "finishes": return of.finish(...(value.split("-") as [Of<typeof Finish>, Of<typeof Edition>]));
    }
  };

  /** Every filter in use in words, the search first. */
  const textsOf = (filters: Filters, names: Names) =>
    valuesOf(filters).flatMap(({ filter, value }) => labelOf(filter, value, names)?.text ?? []);
  return { of, labelOf, textsOf };
}

/** Every choice of the filters, one by one, in the order of the bar. */
export const valuesOf = (filters: Filters) =>
  FilterName.options.flatMap((filter): { filter: FilterName; value: string }[] => {
    const chosen = filters[filter];
    if (typeof chosen === "object") return chosen.map((value) => ({ filter, value }));
    return chosen ? [{ filter, value: String(chosen) }] : [];
  });
