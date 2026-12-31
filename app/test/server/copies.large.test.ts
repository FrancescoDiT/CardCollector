// How long the forms, the changes of the copies and the history take, with 10,000 kinds of owned copies and 33,000 movements, 20,000 of them of one file. The limits are in
// "Speed" of 01-architecture.md: 200 ms for a page, 100 ms for a change. Only the cancellation of a large file has none.
import { beforeAll, expect, test, vi } from "vitest";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import { day, saveDay } from "../jobs/prices/saved.ts";
import { asOwner } from "./cards.ts";
import { add, ago, input, movementRows, takeBack } from "./copies.help.ts";
import { call, done, mario } from "./help.ts";
import { once, quick, quickAndBack } from "./times.ts";
import { wish } from "./wishes.help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

const [READING, WRITING] = [200, 100];
const ROWS = 20_000;
let importId: string;
let since: string;
let wishId: string;
/** A card of Magic that mario owns, one that he does not, and a collection for both. */
let owned: { printingId: string; variantId: string; holdingId: string };
let other: { printingId: string; variantId: string };
let collectionId: string;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { userId } = mario;
  const one = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(db)).rows[0]!;
  await asOwner((owner) => owner.query("ANALYZE portfolio.holding, portfolio.movement"));
  importId = (await one(sql<{ id: string }>`INSERT INTO portfolio.import_batch (user_id, file_name) VALUES (${userId}, 'binder.csv') RETURNING import_batch_id::text AS id`)).id;
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, import_batch_id)
    SELECT holding_id, 1, 'purchase', current_date - (holding_id * n % 300)::int, 3, 'USD', ${importId} FROM portfolio.holding, generate_series(1, 2) n WHERE user_id = ${userId} ORDER BY holding_id LIMIT ${ROWS}`.execute(db);
  await asOwner((owner) => owner.query("ANALYZE portfolio.holding, portfolio.movement"));

  const magic = sql`catalog.printing_variant v JOIN catalog.printing p USING (printing_id) JOIN catalog.game g USING (game_id) JOIN market.price_current c USING (variant_id)`;
  owned = await one(sql<typeof owned>`
    SELECT p.printing_id::text AS "printingId", v.variant_id::text AS "variantId", h.holding_id::text AS "holdingId" FROM ${magic} JOIN portfolio.holding h USING (variant_id)
     WHERE g.code = 'magic' AND h.user_id = ${userId} AND h.allocated = 0 ORDER BY 3 LIMIT 1`);
  other = await one(sql<typeof other>`
    SELECT p.printing_id::text AS "printingId", v.variant_id::text AS "variantId" FROM ${magic}
     WHERE g.code = 'magic' AND NOT EXISTS (SELECT 1 FROM portfolio.holding h WHERE h.variant_id = v.variant_id) ORDER BY 2 LIMIT 1`);
  collectionId = (await one(sql<{ id: string }>`SELECT collection_id::text AS id FROM portfolio.collection WHERE user_id = ${userId} AND game_id IS NULL ORDER BY collection_id LIMIT 1`)).id;
  await asOwner((owner) => owner.query("INSERT INTO market.product_ref (source_id, external_id, variant_id) SELECT source_id, '104999', $1 FROM ingest.source WHERE code = 'cardmarket'", [other.variantId]));
  await saveDay("magic", 3, Object.fromEntries(Array.from({ length: 105_000 }, (_, i) => [i + 1, [1 + (i % 50), 2 + (i % 50)] as [number, number]])));
  wishId = (await wish(mario, { printingId: owned.printingId, collectionId })).ids[0]!;
  const { rows: many } = await sql<{ id: string }>`SELECT variant_id::text AS id FROM catalog.printing_variant ORDER BY md5(variant_id::text || 'added') LIMIT 205`.execute(db);
  for (const [i, { id }] of many.entries()) {
    const { changeId } = await add(mario, id);
    if (i === 0) since = changeId;
  }
}, 120_000);

const readings: [string, () => Promise<Parameters<typeof done<unknown>>[0]>][] = [
  ["the form", () => copies.form(mario, { printingId: owned.printingId })],
  ["the form of a wish", () => copies.wishForm(mario, { wishId })],
  ["the price of a day from the database", () => copies.dayPrices(mario, { printingId: owned.printingId, day: day(200) })],
  ["the price of a day from a file of 105,000 lines", () => copies.dayPrices(mario, { printingId: other.printingId, day: day(1) })],
  ["how many copies can leave on a day", () => copies.available(mario, { holdingId: owned.holdingId, day: ago(100) })],
  ["the first page of the history", () => copies.history(mario, {})],
  ["the page 100", () => copies.history(mario, { page: 100 })],
  ["thirty days", () => copies.history(mario, { days: 30 })],
  ["one kind", () => copies.history(mario, { kind: "pack" })],
  ["one game", () => copies.history(mario, { game: "magic" })],
  ["a search", () => copies.history(mario, { search: "dragon" })],
  ["all the filters", () => copies.history(mario, { game: "magic", search: "drag", kind: "purchase", days: 365 })],
  ["the rows of a file", () => copies.importRows(mario, { importId })],
  ["the last page of the rows of a file, with a search", () => copies.importRows(mario, { importId, search: "dark", page: 9 })],
  ["205 additions", () => copies.justAdded(mario, { since })],
];
test.each(readings)("%s", (name, read) => quick(READING, name, async () => done(await read())));

test("these readings find what they look for", async () => {
  expect(done(await copies.dayPrices(mario, { printingId: other.printingId, day: day(1) })).data.prices).toContainEqual({ variantId: other.variantId, price: expect.any(String), day: day(3) });
  expect(done(await copies.history(mario, { page: 100 })).data.items).toHaveLength(60);
  const { rows, total } = done(await copies.history(mario, {})).data;
  expect(rows - total).toBe(ROWS - 1);
  expect(done(await copies.justAdded(mario, { since })).data).toMatchObject({ copies: 205, items: { length: 200 } });
});

const writings: [string, () => Promise<Parameters<typeof done<unknown>>[0]>][] = [
  ["an addition for a wish, in a collection", () => copies.add(mario, call(input(owned.variantId, { wishId, collectionId, day: ago(40) })))],
  ["a removal", () => copies.remove(mario, call({ holdingId: owned.holdingId, quantity: 1, kind: "sale" }))],
  ["a cancelled movement", async () => {
    const { rows: [last] } = await sql<{ id: string }>`SELECT max(movement_id)::text AS id FROM portfolio.movement WHERE holding_id = ${owned.holdingId}`.execute(db);
    return copies.cancelMovement(mario, call({ movementId: last!.id }));
  }],
];
test.each(writings)("%s, and back", (name, write) => quickAndBack(WRITING, name, write));

test("a file of 20,000 rows goes away and comes back, or says at once what stops it", { timeout: 120_000 }, async () => {
  const before = await movementRows(mario);
  const { data, changeId } = done(await once(null, "a file of 20,000 rows goes away", () => copies.cancelImport(mario, call({ importId }))));
  expect(data).toEqual({ copies: ROWS, waitingFrom: expect.any(String) });
  expect(await movementRows(mario)).toHaveLength(before.length - ROWS);
  done(await once(null, "a file of 20,000 rows goes away, and back", () => takeBack(mario, changeId)));
  expect(await movementRows(mario)).toEqual(before);

  // Every free copy of one card in five is sold today, so without the file they would be fewer than zero
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, allocated - quantity, 'sale' FROM portfolio.holding
     WHERE user_id = ${mario.userId} AND quantity > allocated AND holding_id IN (SELECT holding_id FROM portfolio.movement WHERE import_batch_id = ${importId}) AND holding_id % 5 = 0`.execute(db);
  expect(await once(null, "a file of 20,000 rows that cannot go away", () => copies.cancelImport(mario, call({ importId })))).toMatchObject({ ok: false, error: { code: "importInUse", details: { cards: { length: 20 }, total: expect.any(Number) } } });
});
