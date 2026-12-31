// Reads the file with every card in every language (WU-08, step 4). It has 550,000 rows and 3 GB of text, so it goes by one row at a time, and here stays
// only what the database will have.
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import type { Stats } from "../../record.ts";
import type { SourceCard } from "./scryfall.ts";
import { cardOf, italianOf, oracleOf, pictureOf, printedNameOf, type Card, type ItalianText } from "./texts.ts";

export const LANGUAGES = ["en", "it"] as const;
export type Language = (typeof LANGUAGES)[number];

/** A printing in one language. */
export type Row = Products & {
  id: string;
  oracle: string;
  /** In English, as in the source. */
  name: string;
  printedName: string | null;
  picture: string | null;
  rarity: string;
  artist: string | null;
  released: string;
  finishes: string[];
  oversized: boolean;
};
/** The ids of the shops. Usually only the English row has them. */
type Products = { cardmarket: number | null; tcgplayer: number | null; etched: number | null };

/** One number of a set, with at least one of the two languages. `setId` is ours. */
export type Place = { setId: string; number: string; en?: Row; it?: Row; products: Products };
export type Catalogue = {
  places: Place[];
  cards: Card[];
  /** By oracle_id. A card without an Italian name is not here. */
  italian: Map<string, ItalianText>;
  /** For each set, how many of its numbers are only in another language, or only on a screen. */
  leftOut: Map<string, number>;
};

type Choice<T> = { value: T; rank: (string | number)[] };
/** Whether the first one comes before. The order of the file never matters, or each reading would change the cards. */
function isBetter(a: (string | number)[], b: (string | number)[]): boolean {
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && a[at]! < b[at]!;
}
function choose<T>(among: Map<string, Choice<T>>, key: string, rank: Choice<T>["rank"], value: () => T) {
  const other = among.get(key);
  if (!other || isBetter(rank, other.rank)) among.set(key, { rank, value: value() });
}
const valuesOf = <T>(among: Map<string, Choice<T>>) => new Map([...among].map(([key, { value }]) => [key, value]));

const isKept = (lang: string): lang is Language => LANGUAGES.includes(lang as Language);
const productsOf = (row: SourceCard): Products => ({ cardmarket: row.cardmarket_id ?? null, tcgplayer: row.tcgplayer_id ?? null, etched: row.tcgplayer_etched_id ?? null });
const NONE: Products = { cardmarket: null, tcgplayer: null, etched: null };

/** `setIds` are our sets by the id of Scryfall, and `old` the ids that are not of a card any more: this file can be older than their list. */
export async function readCards(path: string, setIds: ReadonlyMap<string, string>, old: ReadonlySet<string>, stats: Stats, signal: AbortSignal): Promise<Catalogue> {
  const places = new Map<string, Place & { others: (Products & { lang: string })[] }>();
  const cards = new Map<string, Choice<Card>>();
  const italian = new Map<string, Choice<ItalianText>>();
  const unknownSets = new Set<string>();
  const counts = { rows: 0, rows_en: 0, rows_it: 0, rows_merged_or_deleted: 0, italian_rows_without_name: 0, italian_rows_with_some_names: 0 };

  function read(row: SourceCard) {
    counts.rows++;
    const { lang } = row;
    const isPaper = row.games.includes("paper");
    if (old.has(row.id)) return void counts.rows_merged_or_deleted++;
    const setId = setIds.get(row.set_id);
    if (!setId) return void (isPaper && isKept(lang) && unknownSets.add(row.set)); // the digital sets, or one that came after the list
    const key = `${setId} ${row.collector_number}`;
    let place = places.get(key);
    if (!place) places.set(key, (place = { setId, number: row.collector_number, products: NONE, others: [] }));
    if (!isPaper) return;
    if (!isKept(lang)) return void place.others.push({ lang, ...productsOf(row) });

    counts[`rows_${lang}`]++;
    const oracle = oracleOf(row);
    place[lang] = {
      id: row.id, oracle, name: row.name, printedName: printedNameOf(row), picture: pictureOf(row), rarity: row.rarity, artist: row.artist ?? null,
      released: row.released_at, finishes: row.finishes, oversized: row.oversized, ...productsOf(row),
    };
    choose(cards, oracle, [row.layout === "reversible_card" ? 1 : 0, lang, row.id], () => cardOf(row));
    if (lang !== "it") return;
    const text = italianOf(row);
    if (!text) return void counts.italian_rows_without_name++;
    if (!text.hasEveryName) counts.italian_rows_with_some_names++;
    // The names of every face first, then the most complete one, then the last one that was printed.
    choose(italian, oracle, [text.hasEveryName ? 0 : 1, text.missing, -Date.parse(row.released_at), row.id], () => text);
  }

  const unzipped = createGunzip();
  unzipped.setEncoding("utf8");
  await pipeline(createReadStream(path), unzipped, async (parts: AsyncIterable<string>) => {
    let rest = "";
    for await (const part of parts) {
      const lines = (rest + part).split("\n");
      rest = lines.pop()!;
      for (const line of lines) if (line) read(JSON.parse(line) as SourceCard);
    }
    if (rest) read(JSON.parse(rest) as SourceCard);
  }, { signal });

  const kept: Place[] = [];
  const leftOut = new Map<string, number>();
  for (const { others, ...place } of places.values()) {
    if (!place.en && !place.it) leftOut.set(place.setId, (leftOut.get(place.setId) ?? 0) + 1);
    else kept.push({ ...place, products: productsWhere(place, others) });
  }
  Object.assign(stats, counts, { sets_unknown: [...unknownSets].sort(), numbers_left_out: [...leftOut.values()].reduce((a, b) => a + b, 0) });
  return { places: kept, cards: [...valuesOf(cards).values()], italian: valuesOf(italian), leftOut };
}

/** Without an English row each id can be on any language: the Italian one, otherwise the first by name of the language, so a link does not change at every reading. */
function productsWhere({ en, it }: Place, others: (Products & { lang: string })[]): Products {
  if (en) return { cardmarket: en.cardmarket, tcgplayer: en.tcgplayer, etched: en.etched };
  const rows = [it!, ...others.toSorted((a, b) => (a.lang < b.lang ? -1 : 1))];
  const first = (shop: keyof Products) => rows.find((row) => row[shop] !== null)?.[shop] ?? null;
  return { cardmarket: first("cardmarket"), tcgplayer: first("tcgplayer"), etched: first("etched") };
}
