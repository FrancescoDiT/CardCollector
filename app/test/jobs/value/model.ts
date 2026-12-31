// The value of each day computed apart, only from the movements, the links and the files of the test, to compare it with the one of the database.
import type { Game } from "@/jobs/prices/files.ts";
import { writeLinks, markBeforeLinks } from "@/jobs/prices/links.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner, version } from "../../server/cards.ts";
import { day, forgetDays, saveDay, saveSingles, type Products } from "../prices/saved.ts";

type Card = { game: Game; finish: "normal" | "other"; variantId: string };
const find = async (game: Game, code: string, words: string): Promise<Card> =>
  ({ game, finish: ["foil", "reverse"].includes(words) ? "other" : "normal", variantId: (await version(code, words)).variantId });
/** The versions that the tests use. The product of each one is in `links`. */
export const CARDS = [
  await find("magic", "fin 116", "normal"), await find("magic", "fin 116", "foil"), await find("magic", "fin 300", "normal"),
  await find("pokemon", "MEW 037", "normal"), await find("pokemon", "MEW 037", "reverse"), await find("pokemon", "MEW 006", "holo"),
];

// The refresh closes a transaction for each day, and the tests compute thousands of them: they do not wait for the disk.
await asOwner((owner) => owner.query(`ALTER DATABASE ${owner.escapeIdentifier(owner.database!)} SET synchronous_commit = off`));

export type World = {
  /** By game and days ago. Null for a file that cannot be read, nothing for one that is not there. */
  files: Partial<Record<`${Game} ${number}`, Products | null>>;
  /** The product of a version. */
  links: Map<string, number>;
};

/** Nobody has a card, and nothing was ever loaded. Every product up to 99 is a single card. */
export async function newWorld(): Promise<World> {
  await asOwner((owner) => owner.query("TRUNCATE portfolio.holding, portfolio.value_daily, market.price_history, market.price_current, market.product_ref, ingest.sync_run CASCADE"));
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1, value_running_from = NULL`.execute(db);
  await forgetDays();
  for (const game of ["magic", "pokemon"] as const) await saveSingles(game, Array.from({ length: 99 }, (_, i) => i + 1));
  return { files: {}, links: new Map() };
}

export async function file(world: World, game: Game, daysAgo: number, products: Products | null) {
  world.files[`${game} ${daysAgo}`] = products;
  await saveDay(game, daysAgo, products ?? { 1: 1000 }, products ? undefined : "cut");
}

/** Writes a link as every import does. */
export async function link(world: World, { variantId, game }: Card, product: number | null) {
  if (product === null) world.links.delete(variantId);
  else world.links.set(variantId, product);
  const links = [{ variantId, externalId: product === null ? null : String(product) }];
  await markBeforeLinks(db, "cardmarket", links);
  await db.transaction().execute((trx) => writeLinks(trx, "cardmarket", game, links));
}

/** In cents, or null when there is none in the file of that day and of the 59 before. */
function priceOf({ files, links }: World, { variantId, game, finish }: Card, daysAgo: number): number | null {
  const product = links.get(variantId);
  if (product === undefined) return null;
  for (let ago = daysAgo; ago < daysAgo + 60; ago++) {
    const prices = [files[`${game} ${ago}`]?.[product] ?? ""].flat();
    const price = Number(prices[finish === "normal" ? 0 : 1] ?? "");
    if (price > 0) return Math.round(price * 100);
  }
  return null;
}

type Values = Record<string, [cards: number, priced: number, euros: string]>;

/** What is wrong in the value of a person, day by day. Before the first price of that person a day without any price can have no row. */
export async function wrongDays(world: World, userId: string): Promise<string[]> {
  const { rows: movements } = await sql<{ variantId: string; delta: number; ago: number }>`
    SELECT h.variant_id::text AS "variantId", m.delta, current_date - m.occurred_on AS ago FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id) WHERE h.user_id = ${userId}`.execute(db);
  const { rows } = await sql<{ day: string; game: string; cards: number; priced: number; euros: string }>`
    SELECT v.day::text AS day, g.code AS game, v.cards, v.priced_cards AS priced, v.total_value AS euros FROM portfolio.value_daily v JOIN catalog.game g USING (game_id) WHERE v.user_id = ${userId}`.execute(db);
  const saved: Values = Object.fromEntries(rows.map(({ day, game, cards, priced, euros }) => [`${day} ${game}`, [cards, priced, euros]]));

  const wrong: string[] = [];
  let priceSeen = false;
  for (let ago = Math.max(-1, ...movements.map((movement) => movement.ago)); ago >= 0; ago--) {
    const today: Values = {};
    for (const card of CARDS) {
      const copies = movements.filter((movement) => movement.variantId === card.variantId && movement.ago >= ago).reduce((sum, { delta }) => sum + delta, 0);
      if (copies === 0) continue;
      const price = priceOf(world, card, ago);
      const [cards, priced, euros] = today[card.game] ?? [0, 0, "0"];
      today[card.game] = [cards + copies, priced + (price === null ? 0 : copies), (Number(euros) + (copies * (price ?? 0)) / 100).toFixed(2)];
    }
    priceSeen ||= Object.values(today).some(([, priced]) => priced > 0);
    for (const [game, should] of Object.entries(today)) {
      const key = `${day(ago)} ${game}`;
      const is = saved[key];
      delete saved[key];
      if (JSON.stringify(is) !== JSON.stringify(should) && (priceSeen || is)) wrong.push(`${key}: ${JSON.stringify(is)} should be ${JSON.stringify(should)}`);
    }
  }
  return [...wrong, ...Object.keys(saved).map((key) => `${key}: no copies on that day`)];
}
