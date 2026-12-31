// List of the owned cards and saved filters. Server: WU-44. Screens: WU-26, WU-34.
// The grid and the table have one row for each kind of copy: one version of a card, in one language and condition. The binder has one pocket for each version.
// The filters are in the address of the page and in the saved filters too, so this file also says how to read them from there.

import { z } from "zod";
import { PrintingBrief, SetBrief, Tells, Version } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { reading, writing } from "./core.ts";
import { nameTaken, notFound, nothing } from "./errors.ts";
import { PlaceBrief } from "./places.ts";
import {
  Amount, CardLanguage, CardView, CollectionId, Condition, Count, Edition, Finish, Game, GameScope, HoldingId, MAX_SELECTED, Name, PageNumber, pageOf, PlaceId,
  RarityId, SavedFilterId, SearchText, SetId, Total,
} from "./values.ts";

// ---------- the filters ----------

/** Finish and edition are one choice, "holo-none" or "normal-first": Yu-Gi-Oh! cards differ by edition, the others by finish. */
export const FinishChoice = z.templateLiteral([Finish, "-", Edition]);

/** "none" is about the cards that are in no collection at all. The spare copies of a card that is in a collection do not count. */
const CollectionChoice = z.union([z.literal("none"), CollectionId]);
/** "none" is about the copies that have no place yet. */
const PlaceChoice = z.union([z.literal("none"), PlaceId]);

/** The filters with a list of values: the schema of one value, and the name of the filter in the address. */
const LISTS = {
  sets: { value: SetId, address: "set" },
  collections: { value: CollectionChoice, address: "collection" },
  places: { value: PlaceChoice, address: "place" },
  languages: { value: CardLanguage, address: "lang" },
  rarities: { value: RarityId, address: "rarity" },
  conditions: { value: Condition, address: "condition" },
  finishes: { value: FinishChoice, address: "finish" },
} as const;
type ListName = keyof typeof LISTS;
const listNames = Object.keys(LISTS) as ListName[];

/** The most values of one filter. */
export const MAX_VALUES = 100;
const values = <Value extends z.ZodType>(value: Value) =>
  z
    .array(value)
    .max(MAX_VALUES)
    .refine((list) => new Set(list).size === list.length)
    .default([]);

/**
 * What the person has chosen. Nothing chosen in a filter means everything. One of the values of a filter is enough, and all the filters have to agree.
 * Collections and places look at each copy: the same copy has to be in a chosen collection and in a chosen place.
 */
export const Filters = z.strictObject({
  /** Names and printed codes, with the rule of catalogue.ts. */
  query: SearchText.default(""),
  sets: values(LISTS.sets.value),
  collections: values(LISTS.collections.value),
  /** Only cards with a copy that is in no collection. With some places, the free copy has to be in one of them. */
  free: z.boolean().default(false),
  places: values(LISTS.places.value),
  languages: values(LISTS.languages.value),
  rarities: values(LISTS.rarities.value),
  conditions: values(LISTS.conditions.value),
  finishes: values(LISTS.finishes.value),
});
export type Filters = z.output<typeof Filters>;

export const FilterName = z.enum(["query", "sets", "collections", "free", "places", "languages", "rarities", "conditions", "finishes"]);
export type FilterName = z.output<typeof FilterName>;

/** The filters that hide something, in the order of the bar. */
export const activeFilters = (filters: Filters): FilterName[] =>
  FilterName.options.filter((name) => (typeof filters[name] === "object" ? filters[name].length > 0 : Boolean(filters[name])));

/** True when the two show the same cards. The order of the values does not count. */
export const sameFilters = (a: Filters, b: Filters) =>
  a.query === b.query && a.free === b.free && listNames.every((name) => a[name].length === b[name].length && new Set<string>([...a[name], ...b[name]]).size === a[name].length);

// ---------- the order ----------

export const Sort = z.enum([
  /** By the moment of the registration, not by the day given to the copy. */
  "added",
  /** Price of all the copies of the row. */
  "value",
  "price",
  "name",
  /** The newest expansion first, whatever the direction, then its cards by number. */
  "number",
  "quantity",
]);
export type Sort = z.output<typeof Sort>;
export const Direction = z.enum(["asc", "desc"]);
export type Direction = z.output<typeof Direction>;

/** The direction that people expect first. What has no price is last in both directions. */
export const FIRST_DIRECTION: Readonly<Record<Sort, Direction>> = { added: "desc", value: "desc", price: "desc", name: "asc", number: "asc", quantity: "desc" };

// ---------- the address, and other things written long ago or by hand ----------

type Words = Readonly<Record<string, unknown>>;

const asWords = (raw: unknown): Words => (typeof raw === "object" && raw !== null ? (raw as Words) : {});

/** The values that are right, each one once. In the address they are one text with commas. */
function keep<Value extends z.ZodType>(value: Value, raw: unknown): z.output<Value>[] {
  const texts = (Array.isArray(raw) ? raw : [raw]).flatMap((one) => (typeof one === "string" ? one.split(",") : []));
  const right = texts.flatMap((text) => {
    const read = value.safeParse(text);
    return read.success ? [read.data] : [];
  });
  return [...new Set(right)].slice(0, MAX_VALUES);
}

/**
 * The filters from a saved filter, or from anything else that can be old. It never fails: a wrong value is left out and the others stay.
 * Whether a collection or a place still exists is another question, and only the server knows it.
 */
export function filtersFrom(raw: unknown): Filters {
  const words = asWords(raw);
  const lists = Object.fromEntries(listNames.map((name) => [name, keep(LISTS[name].value, words[name])]));
  return { query: SearchText.catch("").parse(words.query), free: words.free === true, ...lists } as Filters;
}

/** What the address of the page says. The game is the one chosen in the header. Every page has it in the address. */
export type CardListAddress = { game: z.output<typeof GameScope>; filters: Filters; sort: Sort; direction: Direction; view: z.output<typeof CardView> | null; page: number };

/**
 * Reads the address. It never fails either, so an old link still opens the list. The server reads `searchParams` of the page. The browser reads its own
 * address (`useSearchParams`) and never what the page was given: after Back that is what the first drawing had, without what was typed since.
 * A word written twice is read in the same way from both: the last one counts, and for a list all of them.
 */
export function readAddress(raw: Readonly<Record<string, string | string[] | undefined>> | URLSearchParams): CardListAddress {
  const words = raw instanceof URLSearchParams ? Object.fromEntries([...new Set(raw.keys())].map((key) => [key, raw.getAll(key)])) : raw;
  const last = (key: string) => [words[key]].flat().at(-1);
  const lists = Object.fromEntries(listNames.map((name) => [name, words[LISTS[name].address]]));
  const sort = Sort.catch("added").parse(last("sort"));
  return {
    game: GameScope.catch(null).parse(last("game")),
    filters: filtersFrom({ query: last("q"), free: last("free") === "1", ...lists }),
    sort,
    direction: Direction.catch(FIRST_DIRECTION[sort]).parse(last("dir")),
    view: CardView.nullable().catch(null).parse(last("view")),
    page: PageNumber.catch(1).parse(Number(last("page") ?? 1)),
  };
}

/** Writes the address. What is the usual value is not written, so the list without filters has a clean address. */
export function writeAddress({ game, filters, sort, direction, view, page }: CardListAddress): URLSearchParams {
  const words: [string, string | false][] = [
    ["game", game ?? false],
    ["q", filters.query],
    ...listNames.map((name): [string, string] => [LISTS[name].address, filters[name].join(",")]),
    ["free", filters.free && "1"],
    ["sort", sort !== "added" && sort],
    ["dir", direction !== FIRST_DIRECTION[sort] && direction],
    ["view", view ?? false],
    ["page", page > 1 && String(page)],
  ];
  return new URLSearchParams(words.filter((word): word is [string, string] => Boolean(word[1])));
}

// ---------- what the list shows ----------

const RarityName = z.strictObject({ rarityId: RarityId, game: Game, name: z.string() });

/** The names of the chosen values that are rows of the database. The screens have the texts of the others: languages, conditions, finishes and "none". */
const names = (max: number) =>
  z.strictObject({
    sets: z.array(SetBrief).max(max),
    collections: z.array(CollectionBrief).max(max),
    places: z.array(PlaceBrief).max(max),
    rarities: z.array(RarityName).max(max),
  });

/** Chosen collections and places that do not exist any more. The list opens without them, and the screen says so. */
export const Gone = z.strictObject({ collections: Count, places: Count });

export const Summary = z.strictObject({
  /** Different cards. Two finishes, or two languages, of one card count once. */
  cards: Count,
  /** Copies that pass. With a collection or a place chosen, only the ones that are there. */
  copies: Count,
  /** Every copy of the same rows. When they are more than `copies` the screen says "of 60 owned". */
  owned: Count,
  /** Of `copies`. */
  value: Total,
});

/** Why the list is empty, and what helps. */
export const Empty = z.discriminatedUnion("why", [
  /** The person has no card. */
  z.strictObject({ why: z.literal("noCards") }),
  /** The person has cards, and none of the chosen game. */
  z.strictObject({ why: z.literal("noCardsInGame") }),
  z.strictObject({
    why: z.literal("filters"),
    /** Different cards that come back without one filter, only for the filters that help by themselves. */
    without: z.array(z.strictObject({ filter: FilterName, cards: z.int().min(1) })).max(FilterName.options.length),
    /** Different cards that pass the same filters in all the games. Zero when no game is chosen. */
    everywhere: Count,
  }),
]);

/** What is around the cards. The binder gives it too, so a screen asks only for the view that it shows. */
const around = {
  /** The filters in use: the ones asked, without what is gone. The screen takes away of its own only what is missing here, and never touches the text. */
  filters: Filters,
  gone: Gone,
  names: names(MAX_VALUES),
  summary: Summary,
  /** Null when there is something to show. */
  empty: Empty.nullable(),
};

/** The choices of the person on this page. */
const view = {
  filters: Filters,
  game: GameScope,
  sort: Sort.default("added"),
  /** Null is the first direction of that order. */
  direction: Direction.nullable().default(null),
};

/** One kind of copy: a version in a language and a condition. */
export const OwnedCard = z.strictObject({
  holdingId: HoldingId,
  /** Its picture is the one in the language of the copy, when there is one. */
  printing: PrintingBrief,
  version: Version,
  lang: CardLanguage,
  condition: Condition,
  /** Every copy of this kind. A collection or a place chosen in the filters never divides a row, so the rows can say more than `summary`. */
  copies: z.int().min(1),
  /** Of those, the ones that are in no collection. */
  free: Count,
  /** One copy. */
  price: Amount.nullable(),
  /** All the copies of the row. */
  value: Amount.nullable(),
});

/** The owned cards that pass the filters, in the chosen order, with the totals above them. When none passes, it says which filter to remove. */
export const list = reading({
  name: "cards.list",
  live: true,
  input: z.strictObject({ ...view, page: PageNumber }),
  output: pageOf(OwnedCard).extend(around),
});

/** All the copies of one version that pass the filters, in every language and condition. */
export const CardPocket = z.strictObject({
  printing: PrintingBrief,
  version: Version,
  /** Language of the kind with the most copies. The picture is in this language when it exists. */
  lang: CardLanguage,
  copies: z.int().min(1),
  /** One copy of the kind with the most copies. */
  price: Amount.nullable(),
  tells: Tells,
});

/** Some pages of the same list as a binder, nine pockets each. A pocket is placed by the copies and the value of all it holds, and by its newest copy. */
export const binder = reading({
  name: "cards.binder",
  live: true,
  input: z.strictObject({
    ...view,
    /** First page wanted. After the last one the answer has no sheets. */
    from: PageNumber,
    pages: z.int().min(1).max(8).default(4),
  }),
  output: z.strictObject({
    /** Pages of the binder, at least 1. */
    pages: z.int().min(1),
    /** Only the last page can have fewer than nine pockets. */
    sheets: z.array(z.strictObject({ page: z.int().min(1), pockets: z.array(CardPocket).min(1).max(9) })).max(8),
    pockets: Count,
    ...around,
  }),
});

/** The groups of the filter bar. "Has free copies" is in the group of the collections. */
export const FilterGroup = z.enum(["sets", "collections", "places", "languages", "rarities", "conditions", "finishes"]);

/** The choices of the filters, each one with the number of cards behind it. Only for the groups that are open on the screen, because the numbers change at every choice. */
export const options = reading({
  name: "cards.options",
  live: true,
  input: z.strictObject({ filters: Filters, game: GameScope, groups: z.array(FilterGroup).min(1).max(FilterGroup.options.length) }),
  /**
   * `cards` are the different cards that the list would show with this choice alone in its filter, and the other filters as they are. Zero is kept:
   * the screen shows the choice, off. A group that was not asked is null. A choice that no card of the chosen game has is not in the list.
   */
  output: z.strictObject({
    /** By game, the newest first. */
    sets: z.array(SetBrief.extend({ cards: Count })).max(5000).nullable(),
    collections: z
      .strictObject({
        /** "Has free copies". */
        free: Count,
        none: Count,
        /** The ones that can hold a card of the chosen game, in the order they were made. */
        items: z.array(CollectionBrief.extend({ cards: Count })),
      })
      .nullable(),
    /** Every place of the person, by name. */
    places: z.strictObject({ none: Count, items: z.array(PlaceBrief.extend({ cards: Count })) }).nullable(),
    languages: z.array(z.strictObject({ lang: CardLanguage, cards: Count })).max(CardLanguage.options.length).nullable(),
    /** By game, the most common first. */
    rarities: z.array(RarityName.extend({ cards: Count })).max(500).nullable(),
    /** The best first. */
    conditions: z.array(z.strictObject({ condition: Condition, cards: Count })).max(Condition.options.length).nullable(),
    finishes: z
      .array(z.strictObject({ finish: Finish, edition: Edition, cards: Count }))
      .max(Finish.options.length * Edition.options.length)
      .nullable(),
  }),
});

// ---------- the selection ----------

/** The rows that "Select all" selects: every row that passes the filters, or the first 500 in the order of the list. */
export const ids = reading({
  name: "cards.ids",
  live: true,
  input: z.strictObject(view),
  output: z.strictObject({
    holdingIds: z.array(HoldingId).max(MAX_SELECTED),
    /** All the rows that pass. When there are more than 500 the screen says that the others are not selected. */
    total: Count,
  }),
});

/** The numbers of a selection, for its bar and for the window that says where the free copies are. What each collection would take is in `collections.takingCopies`. */
export const selection = reading({
  name: "cards.selection",
  live: true,
  input: z.strictObject({
    holdingIds: z.array(HoldingId).min(1).max(MAX_SELECTED),
    /** The filters of now. A selection stays when they change. */
    filters: Filters,
    game: GameScope,
  }),
  output: z.strictObject({
    /** Rows that still exist. */
    rows: Count,
    copies: Count,
    /** The copies that can be moved. The others are in a collection, and stay there. */
    free: Count,
    /** Selected rows that the filters of now leave out. */
    hidden: Count,
    /** Where the free copies are now. Null is "no place". Only the places that have some. */
    places: z.array(z.strictObject({ placeId: PlaceId.nullable(), free: z.int().min(1) })).max(MAX_SELECTED),
  }),
});

// ---------- the saved filters ----------

/**
 * With so many no other one can be saved, because each of them shows a number that is counted when the page opens.
 * The undo of a removal always puts the filter back, so for a while there can be some more.
 */
export const MAX_SAVED = 50;

export const SavedFilter = z.strictObject({
  savedFilterId: SavedFilterId,
  name: z.string(),
  /** Without what is gone. With nothing left the button is off. */
  filters: Filters,
  gone: Gone,
  /** Different cards of the chosen game that it shows. */
  cards: Count,
});

/** The saved filters in the order they were made, each with the number of its cards. The panel of Command K uses them too. A saved filter does not remember the game. */
export const savedFilters = reading({
  name: "cards.savedFilters",
  live: true,
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({
    savedFilters: z.array(SavedFilter).max(2 * MAX_SAVED),
    /** For all of them together. */
    names: names(2 * MAX_SAVED * MAX_VALUES),
  }),
});

/** A saved filter has at least one filter. */
const FiltersToSave = Filters.refine((filters) => activeFilters(filters).length > 0);

/** There are already 50 saved filters. One of them has to go first. */
export const tooManySaved = nothing;

/** Saves the filters in use with a name. */
export const saveFilter = writing({
  name: "cards.saveFilter",
  input: z.strictObject({ name: Name, filters: FiltersToSave }),
  output: z.strictObject({ savedFilterId: SavedFilterId }),
  errors: { nameTaken, tooManySaved },
});

/** Gives a saved filter another name. */
export const renameFilter = writing({
  name: "cards.renameFilter",
  input: z.strictObject({ savedFilterId: SavedFilterId, name: Name }),
  output: z.strictObject({}),
  errors: { notFound, nameTaken },
});

/** Puts the filters in use in the place of the saved ones. */
export const changeFilter = writing({
  name: "cards.changeFilter",
  undo: true,
  input: z.strictObject({ savedFilterId: SavedFilterId, filters: FiltersToSave }),
  output: z.strictObject({}),
  errors: { notFound },
});

/** Removes a saved filter. The undo puts it back in its place among the others. */
export const removeFilter = writing({
  name: "cards.removeFilter",
  undo: true,
  input: z.strictObject({ savedFilterId: SavedFilterId }),
  output: z.strictObject({}),
  errors: { notFound },
});
