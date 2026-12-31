// How long the page of a card and the places take, with 10,000 kinds of owned copies (WU-46, step 16). The limits are in "Speed" of 01-architecture.md: 200 ms for a reading and
// 100 for a writing. Only a place with thousands of cards has none.
import { beforeAll, expect, test, vi } from "vitest";
import * as cardPage from "@/server/card-page/card-page.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import { asOwner } from "./cards.ts";
import { takeBack } from "./copies.help.ts";
import { call, done, mario } from "./help.ts";
import { once, quick, quickAndBack } from "./times.ts";

const [READING, WRITING] = [200, 100];
/** A card owned in 24 kinds, with a year of prices for its versions and 60 movements for each kind, and a card with hundreds of other printings. */
let full: string;
let land: string;
const LANDS = 300;
let holdings: string[];
let box: string;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { userId } = mario;
  const { rows: [card] } = await sql<{ id: string }>`
    SELECT v.printing_id::text AS id FROM catalog.printing_variant v JOIN market.price_current USING (variant_id) GROUP BY v.printing_id HAVING count(*) >= 2 ORDER BY v.printing_id LIMIT 1`.execute(db);
  full = card!.id;
  await sql`
    INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
    SELECT ${userId}, v.variant_id, l, c FROM (SELECT variant_id FROM catalog.printing_variant WHERE printing_id = ${full} ORDER BY variant_id LIMIT 2) v, unnest('{it,en,de}'::text[]) l, unnest('{MT,NM,EX,GD}'::text[]) c
    ON CONFLICT DO NOTHING`.execute(db);
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency)
    SELECT holding_id, 1, 'purchase', current_date - n * 10, 3, 'USD' FROM portfolio.holding JOIN catalog.printing_variant USING (variant_id), generate_series(1, 60) n
     WHERE user_id = ${userId} AND printing_id = ${full}`.execute(db);
  const { rows: lands } = await sql<{ printing: string; card: string }>`
    SELECT p.printing_id::text AS printing, p.card_id::text AS card FROM catalog.printing p JOIN catalog.game g USING (game_id)
     WHERE p.retired_on IS NULL AND g.code = 'magic' ORDER BY md5(p.printing_id::text) LIMIT ${LANDS + 1}`.execute(db);
  land = lands[0]!.printing;
  await asOwner(async (owner) => {
    await owner.query("UPDATE catalog.printing SET card_id = $1 WHERE printing_id = ANY ($2)", [lands[0]!.card, lands.map(({ printing }) => printing)]);
    await owner.query(`
      INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price)
      SELECT variant_id, source_id, current_date - n, currency, metric, reference_price + n % 9 FROM market.price_current JOIN catalog.printing_variant USING (variant_id), generate_series(0, 400) n
       WHERE printing_id = $1 ON CONFLICT DO NOTHING`, [full]);
    await owner.query("ANALYZE portfolio.holding, portfolio.movement, catalog.printing");
  });
  holdings = (await sql<{ id: string }>`
    SELECT holding_id::text AS id FROM portfolio.holding WHERE user_id = ${userId} AND quantity > allocated ORDER BY md5(holding_id::text) LIMIT 500`.execute(db)).rows.map(({ id }) => id);
  box = done(await places.create(mario, call({ name: "Large box", kind: "box" }))).data.place.placeId;
}, 120_000);

const readings: [string, () => Promise<Parameters<typeof done<unknown>>[0]>][] = [
  ["the head", () => cardPage.head(mario, { printingId: full })],
  ["the prices of a year", () => cardPage.prices(mario, { printingId: full, days: 365 })],
  ["the prices of a year in dollars", () => cardPage.prices({ ...mario, currency: "USD" }, { printingId: full, days: 365 })],
  ["the copies", () => cardPage.copies(mario, { printingId: full })],
  ["the movements", () => cardPage.movements(mario, { printingId: full })],
  ["the last page of the movements", () => cardPage.movements(mario, { printingId: full, page: 24 })],
  ["the other printings of a card with few", () => cardPage.otherPrintings(mario, { printingId: full })],
  ["the other printings of a land", () => cardPage.otherPrintings(mario, { printingId: land })],
  ["the list of the places", () => places.list(mario, {})],
];
test.each(readings)("%s", (name, read) => quick(READING, name, async () => done(await read())));

test("these readings find what they look for", async () => {
  const { holdings: rows } = done(await cardPage.copies(mario, { printingId: full })).data;
  expect(rows.length).toBeGreaterThanOrEqual(24);
  const { versions } = done(await cardPage.prices(mario, { printingId: full, days: 365 })).data;
  expect(versions.filter(({ history }) => history?.points.length === 366).length).toBeGreaterThanOrEqual(2);
  expect(done(await cardPage.movements(mario, { printingId: full })).data.total).toBeGreaterThanOrEqual(1440);
  expect(done(await cardPage.otherPrintings(mario, { printingId: land })).data.total).toBeGreaterThanOrEqual(LANDS);
});

test.each([1, 500])("%i cards go in a place, and back", (cards) =>
  quickAndBack(WRITING, `${cards} cards in a place`, () => places.putAway(mario, call({ holdingIds: holdings.slice(0, cards), placeId: box, note: "row 1" }))));

test("a place with thousands of cards goes away and comes back", async () => {
  // not the ones that the changes above name: an undo puts those back where the changes say
  await sql`UPDATE portfolio.holding SET place_id = ${box}, place_note = 'row ' || holding_id % 40 WHERE user_id = ${mario.userId} AND holding_id <> ALL (${holdings}::bigint[]) AND holding_id % 3 > 0`.execute(db);
  const before = done(await places.list(mario, {})).data;
  const { changeId } = done(await once(null, "a place with thousands of cards goes away", () => places.remove(mario, call({ placeId: box }))));
  done(await once(null, "a place with thousands of cards goes away, and back", () => takeBack(mario, changeId)));
  expect(done(await places.list(mario, {})).data).toEqual(before);
});
