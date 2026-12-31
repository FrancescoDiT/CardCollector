// Collections made with the real operations, and their pages in few words, for the tests of the collections.
import type { z } from "zod";
import type * as contracts from "@/contracts/collections.ts";
import * as collections from "@/server/collections/collections.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import type { Card } from "../database/catalogue.ts";
import { addCards, version } from "./cards.ts";
import { call, done } from "./help.ts";

type Takes = z.input<typeof contracts.create.input>["takes"];
export const make = async (who: Viewer, name: string, takes: Takes = { kind: "all" }) =>
  done(await collections.create(who, call({ name, description: "", hue: 10, takes }))).data.collectionId;
/** Puts one card after the other, so they arrive in this order. Answers with the last one. */
export async function put(who: Viewer, collectionId: string, ...cards: (string | [holdingId: string, quantity: number])[]) {
  let last;
  for (const card of cards) {
    const [holdingId, quantity] = typeof card === "string" ? [card, 1] : card;
    last = done(await collections.putIn(who, call({ collectionId, cards: [{ holdingId, quantity }] })));
  }
  return last!;
}
export const takeAllOut = async (who: Viewer, collectionId: string, ...holdingIds: string[]) =>
  done(await collections.takeOut(who, call({ collectionId, cards: holdingIds.map((holdingId) => ({ holdingId, quantity: null })) })));

export async function customSet({ userId }: Viewer, name: string, printingIds: string[], position = (i: number) => i + 1): Promise<string> {
  const { rows: [made] } = await sql<{ id: string }>`INSERT INTO portfolio.custom_set (user_id, name) VALUES (${userId}, ${name}) RETURNING custom_set_id::text AS id`.execute(db);
  for (const [i, id] of printingIds.entries())
    await sql`INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position) VALUES (${made!.id}, ${id}, ${position(i)})`.execute(db);
  return made!.id;
}

/**
 * Two expansions only for these tests. "MM" of Magic has the numbers from 1 to 30, with the price of the number in euro for the normal version and a foil one of each.
 * "PP" of Pokémon has the numbers from 1 to 12.
 */
export async function twoExpansions() {
  const cards = (word: string, from: number, count: number, versions: (n: number) => Card["versions"]): Card[] =>
    Array.from({ length: count }, (_, i) => ({ number: String(i + 1), name: `${word} ${String.fromCharCode(97 + ((i * 7) % 26))} ${i + 1}`, rarity: "Common", versions: versions(from + i) }));
  await addCards(
    { game: "magic", code: "MM", name: "Many cards", slug: "many-cards", released: "2020-01-01", cards: cards("Wizard", 1, 30, (n) => ({ normal: n, foil: 100 + n })) },
    { game: "pokemon", code: "PP", name: "Pocket cards", slug: "pocket-cards", released: "2020-02-01", cards: cards("Beast", 1, 12, (n) => ({ normal: 50 + n })) },
  );
  return { magic: (n: number, words = "normal") => version(`MM ${n}`, words), pokemon: (n: number) => version(`PP ${n}`) };
}

type BinderInput = Omit<z.input<typeof contracts.binder.input>, "collectionId">;
type Pocket = z.output<typeof contracts.Pocket>;
/** A pocket in few words: "5" is a card with its number, "5x2" two copies of it, "?5" the place of a missing one, "(magic)" a grey pocket, "" an empty one. */
function short(pocket: Pocket) {
  if (pocket.kind === "card") return `${pocket.printing.number}${pocket.copies > 1 ? `x${pocket.copies}` : ""}`;
  if (pocket.kind === "missing") return `?${pocket.printing.number}`;
  return pocket.kind === "hidden" ? `(${pocket.game})` : "";
}

/** The first pages, or the ones asked, with every pocket in few words. The empty pockets at the end are not there. */
export async function pages(who: Viewer, collectionId: string, view: BinderInput = {}) {
  const { sheets, ...answer } = done(await collections.binder(who, { collectionId, pages: 8, ...view })).data;
  const cards = sheets.flatMap(({ pockets }) => pockets.map(short));
  while (cards.at(-1) === "") cards.pop();
  return { ...answer, cards: cards.join(" "), sheets: sheets.map(({ page }) => page) };
}
export const cardsOf = async (who: Viewer, collectionId: string, view: BinderInput = {}) => (await pages(who, collectionId, view)).cards;
