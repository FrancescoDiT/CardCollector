// The value of each day (WU-11, step 8), compared with the one of model.ts.
import { beforeEach, expect, test } from "vitest";
import { alone } from "@/jobs/context.ts";
import { prices } from "@/jobs/prices/prices.ts";
import { value } from "@/jobs/value/value.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { asOwner } from "../../server/cards.ts";
import { forget, own } from "../../server/help.ts";
import { newPerson } from "../prices/people.ts";
import { rowsOf, run, sourcesAnswer } from "../prices/run.ts";
import { day, forgetSingles, singles } from "../prices/saved.ts";
import { CARDS, file, link, newWorld, wrongDays, type World } from "./model.ts";
import { cutConnection, randomDays } from "./value.random.ts";

const [bolt, foil, island, vulpix] = CARDS as [(typeof CARDS)[0], (typeof CARDS)[0], (typeof CARDS)[0], (typeof CARDS)[0]];
const ALL = Array.from({ length: 99 }, (_, i) => i + 1);
let world: World;
let mario: Viewer;
beforeEach(async () => {
  world = await newWorld();
  mario = await newPerson();
  sourcesAnswer(() => singles(ALL));
});

const daysOf = async ({ userId }: Viewer) =>
  (await sql<{ day: string; euros: string; priced: number }>`SELECT day::text AS day, total_value AS euros, priced_cards AS priced FROM portfolio.value_daily WHERE user_id = ${userId} ORDER BY day`.execute(db)).rows;
const count = async (table: string) => Number((await sql<{ n: string }>`SELECT count(*) AS n FROM ${sql.table(table)}`.execute(db)).rows[0]!.n);

test("a small example made by hand: two copies, a sale, and a day without a price", async () => {
  await link(world, bolt, 10);
  await link(world, foil, 10);
  await file(world, "magic", 3, { 10: [2, 5] });
  await file(world, "magic", 2, { 10: [3, 0] });
  await file(world, "magic", 0, { 10: [4, 6] });
  await own(mario, bolt.variantId, 2, { daysAgo: 3 });
  await own(mario, bolt.variantId, -1, { daysAgo: 1, kind: "sale" });
  await own(mario, foil.variantId, 1, { daysAgo: 2 });
  await own(mario, vulpix.variantId, 3, { daysAgo: 1 }); // without a link
  expect(await run(value)).toBe(false);
  const { rows } = await sql`SELECT day::text AS day, code AS game, cards, priced_cards AS priced, total_value AS euros FROM portfolio.value_daily JOIN catalog.game USING (game_id) WHERE user_id = ${mario.userId} ORDER BY day, code`.execute(db);
  expect(rows).toEqual([
    { day: day(3), game: "magic", cards: 2, priced: 2, euros: "4.00" }, // 2 x 2
    { day: day(2), game: "magic", cards: 3, priced: 3, euros: "11.00" }, // 2 x 3, and the foil has the 5 of the day before
    { day: day(1), game: "magic", cards: 2, priced: 2, euros: "8.00" }, // no file: 3 + 5
    { day: day(1), game: "pokemon", cards: 3, priced: 0, euros: "0.00" },
    { day: day(0), game: "magic", cards: 2, priced: 2, euros: "10.00" }, // 4 + 6
    { day: day(0), game: "pokemon", cards: 3, priced: 0, euros: "0.00" },
  ]);
  expect(await wrongDays(world, mario.userId)).toEqual([]);
  expect(await rowsOf("value")).toEqual([{ status: "ok", error: null, version: null, stats: { people: 1, prices: 5 } }]);
});

test("a second time on the same day no row is added, and only what somebody has is in the history", async () => {
  for (const card of [bolt, foil, island]) await link(world, card, 10);
  for (let ago = 5; ago >= 0; ago--) await file(world, "magic", ago, { 10: [1 + ago, 2] });
  await own(mario, bolt.variantId, 1, { daysAgo: 5 });
  await run(prices);
  await run(value);
  const before = [await count("market.price_history"), await count("portfolio.value_daily")];
  expect(before).toEqual([6, 6]);
  await run(value);
  await run(prices, ["--from", day(9)]); // the same files again: every day is computed again, and nothing is added
  await run(value);
  expect([await count("market.price_history"), await count("portfolio.value_daily")]).toEqual(before);
  expect(await wrongDays(world, mario.userId)).toEqual([]);
});

test("twelve files with the sixth cut in half: twelve days, the sixth with the prices of the day before", async () => {
  await link(world, bolt, 10);
  for (let ago = 11; ago >= 0; ago--) await file(world, "magic", ago, ago === 6 ? null : { 10: 20 - ago });
  await own(mario, bolt.variantId, 1, { daysAgo: 11 });
  expect(await run(prices)).toBe(true);
  expect(await run(value)).toBe(false);
  expect((await daysOf(mario)).map(({ euros }) => Number(euros))).toEqual([9, 10, 11, 12, 13, 13, 15, 16, 17, 18, 19, 20]);
  expect((await rowsOf("value")).at(-1)).toMatchObject({ status: "ok", stats: { filesLeftOut: [`${day(6)}/magic`] } });
  // a good copy arrives, and its day is right again
  await file(world, "magic", 6, { 10: 14 });
  await run(prices);
  await run(value);
  expect([(await daysOf(mario))[5]!.euros, await wrongDays(world, mario.userId)]).toEqual(["14.00", []]);
});

test("a card recorded today with a past date changes all its days, and one that is deleted leaves them as they were", async () => {
  await link(world, bolt, 10);
  await link(world, vulpix, 20);
  for (let ago = 12; ago >= 0; ago--) await file(world, "magic", ago, { 10: 5 });
  for (let ago = 12; ago >= 0; ago--) await file(world, "pokemon", ago, { 20: 1 + ago });
  await own(mario, bolt.variantId, 1, { daysAgo: 12 });
  await run(value);
  const before = await daysOf(mario);
  const holding = await own(mario, vulpix.variantId, 2, { daysAgo: 10 });
  await run(value);
  expect(await wrongDays(world, mario.userId)).toEqual([]);
  expect((await daysOf(mario)).length).toBe(13 + 11);
  await sql`DELETE FROM portfolio.movement WHERE holding_id = ${holding}`.execute(db);
  await run(value);
  expect(await daysOf(mario)).toEqual(before);
});

test("a date before the first file has values only from that file on, and a date without a price has the last one of the 59 days before", async () => {
  await link(world, bolt, 10);
  await link(world, island, 11);
  await file(world, "magic", 69, { 10: 7, 11: 7 });
  await file(world, "magic", 68, { 11: 8 });
  await file(world, "magic", 0, { 10: 1 });
  await own(mario, bolt.variantId, 1, { daysAgo: 100 });
  const anna = await newPerson();
  await own(anna, island.variantId, 1, { daysAgo: 9 }); // 59 days after its price
  await run(value);
  const [marios, annas] = [await daysOf(mario), await daysOf(anna)];
  expect([marios[0], marios.at(-1), annas[0], annas[1]]).toEqual([
    { day: day(69), euros: "7.00", priced: 1 }, { day: day(0), euros: "1.00", priced: 1 }, { day: day(9), euros: "8.00", priced: 1 }, { day: day(8), euros: "0.00", priced: 0 },
  ]);
  for (const { userId } of [mario, anna]) expect(await wrongDays(world, userId)).toEqual([]);
});

test("copies that came and went before today count on the days when they were there", async () => {
  await link(world, bolt, 10);
  for (let ago = 6; ago >= 0; ago--) await file(world, "magic", ago, { 10: 5 });
  await own(mario, bolt.variantId, 2, { daysAgo: 5 });
  await own(mario, bolt.variantId, -2, { daysAgo: 2, kind: "sale" });
  await run(value);
  expect(await daysOf(mario)).toEqual([5, 4, 3].map((ago) => ({ day: day(ago), euros: "10.00", priced: 2 })));
});

test("a first link of today gives a price to the past days, and a corrected one takes the wrong prices away", async () => {
  for (let ago = 8; ago >= 0; ago--) await file(world, "magic", ago, ago < 4 ? { 10: 5, 11: 2 + ago } : { 10: 5 });
  await own(mario, bolt.variantId, 1, { daysAgo: 6 });
  await run(prices);
  await run(value);
  expect(await wrongDays(world, mario.userId)).toEqual([]);
  await link(world, bolt, 10);
  await run(value);
  expect((await daysOf(mario)).map(({ euros }) => euros)).toEqual(Array(7).fill("5.00"));
  await link(world, bolt, 11); // it has a price only from three days ago: nothing of the wrong product stays before
  await run(value);
  expect(await daysOf(mario)).toEqual([3, 2, 1, 0].map((ago) => ({ day: day(ago), euros: `${2 + ago}.00`, priced: 1 })));
});

test("without a list of the single cards nothing starts and the days stay to compute, or they would count as done", async () => {
  await link(world, bolt, 10);
  await file(world, "magic", 1, { 10: 5 });
  await own(mario, bolt.variantId, 1, { daysAgo: 1 });
  await forgetSingles();
  sourcesAnswer(() => 404);
  expect(await run(value)).toBe(true);
  expect(await rowsOf("value")).toMatchObject([{ status: "failed", error: expect.stringContaining("products_singles_1.json: answered 404") }]);
  expect(await count("portfolio.value_daily")).toBe(0);
  sourcesAnswer(() => singles(ALL)); // also without a new file it downloads the list by itself
  expect(await run(value)).toBe(false);
  expect(await wrongDays(world, mario.userId)).toEqual([]);
});

test("a change that arrives while the days are computed is not lost", async () => {
  await link(world, bolt, 10);
  await link(world, foil, 10);
  for (let ago = 6; ago >= 0; ago--) await file(world, "magic", ago, { 10: [3, 4 + ago] });
  await own(mario, bolt.variantId, 1, { daysAgo: 3 });
  // Just after the first day is written, somebody records a card of six days ago.
  await asOwner((owner) => owner.query(`
    CREATE FUNCTION pg_temp_meanwhile() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM portfolio.holding WHERE user_id = NEW.user_id AND variant_id = ${foil.variantId}) THEN
        WITH h AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (NEW.user_id, ${foil.variantId}, 'it', 'NM') RETURNING holding_id)
        INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', current_date - 6 FROM h;
      END IF;
      RETURN NULL; END $$;
    CREATE TRIGGER meanwhile AFTER INSERT ON portfolio.value_daily FOR EACH ROW EXECUTE FUNCTION pg_temp_meanwhile();`));
  try {
    await run(value);
    expect((await daysOf(mario)).map(({ priced }) => priced)).toEqual([1, 1, 1, 2, 2, 2, 2]);
    expect(await wrongDays(world, mario.userId)).toEqual([]);
  } finally {
    await asOwner((owner) => owner.query("DROP TRIGGER meanwhile ON portfolio.value_daily; DROP FUNCTION pg_temp_meanwhile()"));
  }
});

test("an account that is removed for good while its turn comes does not stop the others", async () => {
  await link(world, bolt, 10);
  await file(world, "magic", 5, { 10: 3 });
  const [removed, anna] = [await newPerson(), await newPerson()];
  await own(removed, bolt.variantId, 1, { daysAgo: 1 }); // the shortest is the first one, and the account goes away while it is computed
  await own(anna, bolt.variantId, 1, { daysAgo: 5 });
  await asOwner(async (owner) => {
    await owner.query("BEGIN");
    await owner.query("SELECT 1 FROM portfolio.app_user WHERE user_id = $1 FOR UPDATE", [removed.userId]);
    const work = run(value);
    await new Promise((later) => setTimeout(later, 300));
    await owner.query("UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = $1", [removed.userId]);
    await owner.query("DELETE FROM portfolio.app_user WHERE user_id = $1", [removed.userId]);
    await owner.query("COMMIT");
    expect(await work).toBe(false);
  });
  expect(await wrongDays(world, anna.userId)).toEqual([]);
});

test("two refreshes of the same person at the same moment would lose days, so the second one waits before it takes them", async () => {
  await link(world, bolt, 10);
  await file(world, "magic", 1, { 10: 5 });
  await own(mario, bolt.variantId, 1, { daysAgo: 1 });
  const taken = async () => (await sql<{ from: string | null }>`SELECT value_running_from::text AS from FROM portfolio.app_user WHERE user_id = ${mario.userId}`.execute(db)).rows[0]!.from;
  await asOwner(async (first) => {
    await first.query("SELECT pg_advisory_lock(7, $1::integer)", [mario.userId]);
    const work = run(value);
    await new Promise((later) => setTimeout(later, 300));
    expect([await taken(), await daysOf(mario)]).toEqual([null, []]);
    await first.query("SELECT pg_advisory_unlock(7, $1::integer)", [mario.userId]);
    await work;
  });
  expect(await wrongDays(world, mario.userId)).toEqual([]);
});

test("a program that loses its connection in the middle goes on from there the next time", async () => {
  await link(world, bolt, 10);
  for (let ago = 65; ago >= 0; ago--) await file(world, "magic", ago, { 10: 1 + ago });
  await own(mario, bolt.variantId, 1, { daysAgo: 65 });
  const work = alone(new AbortController().signal, (context) => value(context).then(() => {}));
  const stopped = expect(work).rejects.toThrow();
  while ((await daysOf(mario)).length < 5) await new Promise((later) => setTimeout(later, 1));
  await cutConnection();
  await stopped;
  expect((await daysOf(mario)).length).toBeLessThan(66);
  await run(value);
  expect([(await daysOf(mario)).length, await wrongDays(world, mario.userId)]).toEqual([66, []]);
  expect((await rowsOf("value")).map(({ status }) => status)).toEqual(["failed", "ok"]);
});

test("random changes, files and stops give the same days as a separate calculation", { timeout: 120_000 }, async () => {
  for (let seed = 1; seed <= 4; seed++) expect(await randomDays(seed), `seed ${seed}`).toEqual([]);
});

test("a deleted account has its value too", async () => {
  await link(world, bolt, 10);
  await file(world, "magic", 1, { 10: 5 });
  await own(mario, bolt.variantId, 1, { daysAgo: 1 });
  await sql`UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = ${mario.userId}`.execute(db);
  await run(value);
  expect(await wrongDays(world, mario.userId)).toEqual([]);
  await forget(mario);
});
