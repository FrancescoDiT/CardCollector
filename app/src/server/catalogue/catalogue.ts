import "server-only";
import type { z } from "zod";
import * as contracts from "@/contracts/catalogue.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { wordsOf } from "@/lib/words.ts";
import { db, sql } from "../db.ts";
import { defineReading } from "../operation.ts";
import { codeIn } from "../sql/printing.ts";
import type { Subject } from "../subject.ts";
import { lookUp } from "./by-code.ts";
import { cardsWithVersions, foundCards, panelCards } from "./cards.ts";
import { find, findAround, type Found } from "./find.ts";
import { collectionsById, collectionsFound, customSetsById, customSetsFound, ownedAmong, ownedFound, setsById, setsFound } from "./panel.ts";

const NOTHING: Found = { here: 0, everywhere: 0, ids: [] };
const hasWord = (query: string) => wordsOf(query).length > 0;

/** What a collection takes, as a condition on a row `s` of `catalog.printing_search`: the rule of `portfolio.check_collection_item`. Null when the person has no such collection. */
async function takenBy({ userId }: Subject, collectionId: string) {
  const { rows: [limits] } = await sql<{ game: number | null; set: string | null; customSet: string | null }>`
    SELECT game_id AS game, followed_set_id AS set, custom_set_id AS "customSet" FROM portfolio.collection WHERE collection_id = ${collectionId} AND user_id = ${userId}`.execute(db);
  if (!limits) return null;
  const { game, set, customSet } = limits;
  if (set) return sql`s.printing_id IN (SELECT printing_id FROM catalog.printing WHERE set_id = ${set})`;
  if (customSet) return sql`s.printing_id IN (SELECT printing_id FROM portfolio.custom_set_card WHERE custom_set_id = ${customSet})`;
  return game ? sql`s.game_id = ${game}` : sql`true`;
}

export const search = defineReading(contracts.search, async ({ subject, viewer, refuse }, { query, game, collectionId, page }) => {
  const among = collectionId ? ((await takenBy(subject, collectionId)) ?? refuse("notFound")) : undefined;
  const { here, everywhere, ids } = hasWord(query) ? await find(viewer, { query, game, alone: true, among, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }) : NOTHING;
  return {
    items: await foundCards(subject, viewer, ids), page, pages: Math.min(contracts.SEARCH_PAGES, Math.max(1, Math.ceil(here / PAGE_SIZE))), total: here,
    elsewhere: everywhere - here,
  };
});

export const searchForSet = defineReading(contracts.searchForSet, async ({ subject, viewer }, { query, game }) => {
  const limit = contracts.ALL_AT_ONCE;
  const named = hasWord(query) ? await find(viewer, { query, game, limit }) : NOTHING;
  const room = PAGE_SIZE - named.everywhere;
  const around = hasWord(query) && room > 0 ? await findAround({ query, game, limit }) : NOTHING;
  const [foundBy, first, second] = named.everywhere === 0 && around.everywhere > 0 ? (["details", around, NOTHING] as const) : (["name", named, around] as const);
  const items = first.ids.slice(0, PAGE_SIZE);
  const rows = await foundCards(subject, viewer, [...items, ...second.ids.slice(0, room)]);
  return {
    foundBy, total: first.everywhere, items: rows.slice(0, items.length), all: first.everywhere > limit ? null : first.ids,
    around: second.everywhere > 0 ? { total: second.everywhere, items: rows.slice(items.length) } : null,
  };
});

export const cards = defineReading(contracts.cards, async ({ subject, viewer }, { printingIds }) => ({ cards: await foundCards(subject, viewer, [...new Set(printingIds)], "byExpansion") }));

export const versions = defineReading(contracts.versions, async ({ subject, viewer, refuse }, { printingId }) => {
  const [found] = await cardsWithVersions(subject, viewer, [printingId]);
  if (!found) return refuse("notFound");
  const { versions, ...card } = found;
  const { rows: languages } = await sql<z.input<typeof contracts.versions.output>["languages"][number]>`
    SELECT i.lang_code AS lang, ${codeIn("p", sql`i.lang_code`)} AS code, coalesce(i.image_large_url, i.image_small_url) IS NOT NULL AS picture
      FROM catalog.printing p JOIN catalog.printing_i18n i USING (printing_id) WHERE p.printing_id = ${printingId}
     ORDER BY array_position('{it,en}'::text[], i.lang_code), i.lang_code`.execute(db);
  return { card, versions, languages };
});

/** More than any code has. */
const MOST_CARDS = 40;

export const byCode = defineReading(contracts.byCode, async ({ subject, viewer }, typed) => {
  const { knownSet, cards } = (await lookUp([typed]))[0]!;
  const ids = cards.filter(({ retired }) => !retired).map(({ printingId }) => printingId);
  return { knownSet, cards: (await cardsWithVersions(subject, viewer, ids)).slice(0, MOST_CARDS) };
});

const SHOWN = { owned: 6, others: 4, rest: 4 };

export const everything = defineReading(contracts.everything, async ({ subject, viewer }, { query, game }) => {
  if (!hasWord(query)) return { owned: [], inList: 0, others: [], sets: [], customSets: [], collections: [] };
  const [mine, first, sets, customSets, collections] = await Promise.all([
    ownedFound(subject, viewer, query, game, SHOWN.owned), find(viewer, { query, game, limit: PAGE_SIZE }), setsFound(viewer, query, game, SHOWN.rest),
    customSetsFound(subject, query, SHOWN.rest), collectionsFound(subject, query, SHOWN.rest),
  ]);
  const notMine = async ({ ids }: Found) => {
    const owned = await ownedAmong(subject, ids);
    return ids.filter((id) => !owned.has(id)).slice(0, SHOWN.others);
  };
  let others = await notMine(first);
  // Everything that comes first is owned: among as many cards as the owned ones, and four more, there are four others.
  if (others.length < SHOWN.others && first.everywhere > first.ids.length) others = await notMine(await find(viewer, { query, game, limit: mine.everywhere + SHOWN.others }));
  const rows = await panelCards(subject, viewer, [...mine.ids, ...others]);
  return { owned: rows.slice(0, mine.ids.length), inList: mine.here, others: rows.slice(mine.ids.length), sets, customSets, collections };
});

type Opened = z.input<typeof contracts.opened.output>["things"][number];
type Remembered = z.output<typeof contracts.opened.input>["things"][number];
const idOf = (thing: Remembered) => ("printingId" in thing ? thing.printingId : "setId" in thing ? thing.setId : "customSetId" in thing ? thing.customSetId : thing.collectionId);

export const opened = defineReading(contracts.opened, async ({ subject, viewer }, { things }) => {
  const idsOf = (kind: Remembered["kind"]) => things.filter((thing) => thing.kind === kind).map(idOf);
  const [cards, sets, customSets, collections] = await Promise.all([
    panelCards(subject, viewer, idsOf("card")), setsById(viewer, idsOf("set")), customSetsById(subject, idsOf("customSet")), collectionsById(subject, idsOf("collection")),
  ]);
  const found = new Map<string, Opened>([
    ...cards.map((card) => [`card ${card.printingId}`, { kind: "card", card }] as const), ...sets.map((set) => [`set ${set.setId}`, { kind: "set", set }] as const),
    ...customSets.map((customSet) => [`customSet ${customSet.customSetId}`, { kind: "customSet", customSet }] as const),
    ...collections.map((collection) => [`collection ${collection.collectionId}`, { kind: "collection", collection }] as const),
  ]);
  return { things: things.flatMap((thing) => found.get(`${thing.kind} ${idOf(thing)}`) ?? []) };
});
