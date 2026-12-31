// The links to the products (04, import rule 9): what is marked before, what goes away with an old link, and the price that a new one has at once.
import { beforeEach, expect, test } from "vitest";
import { markBeforeLinks, writeLinks, type Link, type LinkSource } from "@/jobs/prices/links.ts";
import type { Game } from "@/jobs/prices/files.ts";
import { db, sql } from "@/server/db.ts";
import { version } from "../../server/cards.ts";
import { own } from "../../server/help.ts";
import { newPerson } from "./people.ts";
import { day, forgetDays, forgetSingles, saveDay, saveSingles } from "./saved.ts";

const bolt = { normal: (await version("fin 116")).variantId, foil: (await version("fin 116", "foil")).variantId, etched: (await version("fin 116", "etched")).variantId };
const vulpix = { normal: (await version("MEW 037")).variantId, reverse: (await version("MEW 037", "reverse")).variantId };
const kojikocy = (await version("MRD-005", "first")).variantId;

beforeEach(async () => {
  await forgetDays();
  await forgetSingles();
  for (const table of ["product_ref", "price_current", "price_history"]) await sql`DELETE FROM ${sql.table(`market.${table}`)}`.execute(db);
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
});

const write = (game: Game, links: Link[], source: LinkSource = "cardmarket") => db.transaction().execute((trx) => writeLinks(trx, source, game, links));
const refs = async () => (await sql<{ source: string; id: string; variantId: string }>`SELECT code AS source, external_id AS id, variant_id::text AS "variantId" FROM market.product_ref JOIN ingest.source USING (source_id) ORDER BY 1, 2, 3::bigint`.execute(db)).rows;
const current = async (variantId: string) =>
  (await sql<{ price: string; on: string; metrics: object }>`SELECT reference_price AS price, captured_on::text AS on, metrics FROM market.price_current WHERE variant_id = ${variantId}`.execute(db)).rows;
const due = async (userId: string) => (await sql<{ day: string }>`SELECT value_due_from::text AS day FROM portfolio.app_user WHERE user_id = ${userId}`.execute(db)).rows[0]!.day;

test("a new link has its price at once, from the newest file that has one, in the column of its finish", async () => {
  await saveSingles("magic", [10, 11]);
  await saveDay("magic", 61, { 11: 9 }); // too old
  await saveDay("magic", 3, { 10: [2, 4] });
  await saveDay("magic", 2, { 10: [3, 0] });
  await saveDay("magic", 1, { 10: [8, 8] }, "cut");
  await saveDay("magic", 0, { 10: ["", ""] });
  const { variantId: other } = await version("fin 300");
  expect(await write("magic", [...Object.values(bolt).map((variantId) => ({ variantId, externalId: "10" })), { variantId: other, externalId: "11" }]))
    .toEqual({ changed: 4, filesLeftOut: [`${day(1)}/magic`] });
  expect(await current(bolt.normal)).toEqual([{ price: "3.00", on: day(2), metrics: { avg: 4, low: 4, avg1: 4, avg7: 4, avg30: 4 } }]);
  expect(await current(bolt.foil)).toEqual([{ price: "4.00", on: day(3), metrics: { avg: 5, low: 5, avg1: 5, avg7: 5, avg30: 5 } }]);
  expect(await current(bolt.etched)).toEqual([]);
  expect(await current(other)).toEqual([]);
});

test("the reverse of Pokémon has the column that Cardmarket calls holo, and Yu-Gi-Oh! only the first one", async () => {
  await saveSingles("pokemon", [20]);
  await saveSingles("yugioh", [30]);
  await saveDay("pokemon", 0, { 20: [1, 2] });
  await saveDay("yugioh", 0, { 30: [5, 6] });
  await write("pokemon", [{ variantId: vulpix.normal, externalId: "20" }, { variantId: vulpix.reverse, externalId: "20" }]);
  await write("yugioh", [{ variantId: kojikocy, externalId: "30" }]);
  expect([(await current(vulpix.normal))[0]!.price, (await current(vulpix.reverse))[0]!.price, (await current(kojikocy))[0]!.price]).toEqual(["1.00", "2.00", "5.00"]);
});

test("a product that is not a single card has no price, nor has any without the list", async () => {
  await saveDay("magic", 0, { 10: 2 });
  const links = [{ variantId: bolt.normal, externalId: "10" }];
  expect(await write("magic", links)).toEqual({ changed: 1, filesLeftOut: [] });
  await saveSingles("magic", [11]);
  await write("magic", [{ ...links[0]!, externalId: null }]);
  await write("magic", links);
  expect(await current(bolt.normal)).toEqual([]);
  expect(await refs()).toEqual([{ source: "cardmarket", id: "10", variantId: bolt.normal }]);
});

test("a first link marks the days since the first copy, also of who has none left and of a deleted account", async () => {
  const [mario, sold, gone, other] = [await newPerson(), await newPerson(), await newPerson(), await newPerson()];
  await own(mario, bolt.normal, 1, { daysAgo: 5 });
  await own(mario, bolt.foil, 1, { daysAgo: 12 });
  await own(sold, bolt.normal, 2, { daysAgo: 30 });
  await own(sold, bolt.normal, -2, { kind: "sale", daysAgo: 20 });
  await own(gone, bolt.normal, 1, { daysAgo: 40 });
  await own(other, vulpix.normal, 1, { daysAgo: 50 });
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await sql`UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = ${gone.userId}`.execute(db);
  const links = [{ variantId: bolt.normal, externalId: "10" }, { variantId: bolt.foil, externalId: "10" }, { variantId: vulpix.normal, externalId: null }];
  await markBeforeLinks(db, "cardmarket", links);
  expect([await due(mario.userId), await due(sold.userId), await due(gone.userId), await due(other.userId)]).toEqual([day(12), day(30), day(40), day(-1)]);

  // already right: not written, and nothing is marked
  await write("magic", links);
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await markBeforeLinks(db, "cardmarket", links);
  expect(await write("magic", links)).toEqual({ changed: 0, filesLeftOut: [] });
  expect([await due(mario.userId), await due(sold.userId)]).toEqual([day(-1), day(-1)]);
});

test("a link that changes takes the prices of the other product with it, and one that goes away too", async () => {
  const anna = await newPerson();
  await own(anna, bolt.normal, 1, { daysAgo: 3 });
  await saveSingles("magic", [10, 12]);
  await saveDay("magic", 1, { 10: 2 });
  await saveDay("magic", 0, { 10: 3, 12: "" as unknown as number });
  await write("magic", [{ variantId: bolt.normal, externalId: "10" }, { variantId: bolt.foil, externalId: "10" }]);
  await sql`INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price) SELECT v, source_id, current_date - 1, 'EUR', 'trend', 2 FROM ingest.source, unnest(${[bolt.normal, bolt.foil]}::bigint[]) v WHERE code = 'cardmarket'`.execute(db);
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);

  const links = [{ variantId: bolt.normal, externalId: "12" }, { variantId: bolt.foil, externalId: "10" }];
  await markBeforeLinks(db, "cardmarket", links);
  expect(await due(anna.userId)).toBe(day(3));
  expect(await write("magic", links)).toEqual({ changed: 1, filesLeftOut: [] });
  expect(await refs()).toEqual([{ source: "cardmarket", id: "10", variantId: bolt.foil }, { source: "cardmarket", id: "12", variantId: bolt.normal }]);
  expect(await current(bolt.normal)).toEqual([]);
  const history = async () => (await sql<{ id: string }>`SELECT variant_id::text AS id FROM market.price_history`.execute(db)).rows.map(({ id }) => id);
  expect(await history()).toEqual([bolt.foil]);

  expect(await write("magic", [{ variantId: bolt.foil, externalId: null }])).toEqual({ changed: 1, filesLeftOut: [] });
  expect([await history(), (await refs()).length]).toEqual([[], 1]);
});

test("a second link of one version goes away, and two for one version are refused", async () => {
  await sql`INSERT INTO market.product_ref (source_id, external_id, variant_id) SELECT source_id, id, ${bolt.normal} FROM ingest.source, unnest('{10,13}'::text[]) id WHERE code = 'cardmarket'`.execute(db);
  expect(await write("magic", [{ variantId: bolt.normal, externalId: "10" }])).toMatchObject({ changed: 1 });
  expect(await refs()).toEqual([{ source: "cardmarket", id: "10", variantId: bolt.normal }]);
  await expect(write("magic", [{ variantId: bolt.foil, externalId: "10" }, { variantId: bolt.foil, externalId: "13" }])).rejects.toThrow("two links for one version");
});

test("TCGplayer has only its link, beside the one of Cardmarket", async () => {
  const anna = await newPerson();
  await own(anna, bolt.normal, 1, { daysAgo: 3 });
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await saveSingles("magic", [10]);
  await saveDay("magic", 0, { 10: 2 });
  await write("magic", [{ variantId: bolt.normal, externalId: "10" }]);
  const links = [{ variantId: bolt.normal, externalId: "10" }, { variantId: bolt.etched, externalId: "77" }];
  await markBeforeLinks(db, "tcgplayer", links);
  expect(await write("magic", links, "tcgplayer")).toEqual({ changed: 2, filesLeftOut: [] });
  expect(await write("magic", [{ variantId: bolt.normal, externalId: null }], "tcgplayer")).toEqual({ changed: 1, filesLeftOut: [] });
  expect(await refs()).toEqual([{ source: "cardmarket", id: "10", variantId: bolt.normal }, { source: "tcgplayer", id: "77", variantId: bolt.etched }]);
  expect([(await current(bolt.normal))[0]!.price, await due(anna.userId)]).toEqual(["2.00", day(-1)]);
});
