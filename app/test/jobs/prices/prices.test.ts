// Loading the saved files (WU-11, steps 2 to 6): which ones, what they write, and what a file or a list that is broken leaves behind.
import { beforeEach, expect, test } from "vitest";
import { WrongWords } from "@/jobs/context.ts";
import { writeLinks } from "@/jobs/prices/links.ts";
import { prices } from "@/jobs/prices/prices.ts";
import type { Game } from "@/jobs/prices/files.ts";
import { savedSingles } from "@/jobs/prices/singles.ts";
import { db, sql } from "@/server/db.ts";
import { version } from "../../server/cards.ts";
import { day, forgetDays, forgetSingles, saveDay, saveSingles, singles } from "./saved.ts";
import { rowsOf, run, sourcesAnswer } from "./run.ts";

const bolt = { normal: (await version("fin 116")).variantId, foil: (await version("fin 116", "foil")).variantId, etched: (await version("fin 116", "etched")).variantId };
const vulpix = { normal: (await version("MEW 037")).variantId, reverse: (await version("MEW 037", "reverse")).variantId };
const link = (game: Game, variantIds: string[], externalId: string) =>
  db.transaction().execute((trx) => writeLinks(trx, "cardmarket", game, variantIds.map((variantId) => ({ variantId, externalId }))));

beforeEach(async () => {
  await forgetDays();
  await forgetSingles();
  for (const table of ["market.product_ref", "market.price_current", "ingest.sync_run"]) await sql`DELETE FROM ${sql.table(table)}`.execute(db);
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await link("magic", Object.values(bolt), "10");
  await link("pokemon", Object.values(vulpix), "20");
  sourcesAnswer((address) => singles(address.endsWith("products_singles_1.json") ? [10, 11] : [20]));
});

const current = async () =>
  (await sql<{ id: string; price: string; on: string }>`SELECT variant_id::text AS id, reference_price AS price, captured_on::text AS on FROM market.price_current ORDER BY variant_id`.execute(db)).rows;
const due = async () => (await sql<{ day: string }>`SELECT DISTINCT value_due_from::text AS day FROM portfolio.app_user`.execute(db)).rows.map(({ day }) => day);

test("every file that is not loaded, from the oldest, and the days of everybody are marked", async () => {
  const asked = sourcesAnswer((address) => singles(address.endsWith("products_singles_1.json") ? [10, 11] : [20]));
  await saveDay("magic", 2, { 10: [1, 2], 999: 7 });
  await saveDay("magic", 1, { 10: [1.5, ""] });
  await saveDay("pokemon", 1, { 20: [3, 4] });
  await saveDay("yugioh", 1, { 30: 5 }); // no version of Yu-Gi-Oh! has a link: it waits for the first one
  expect(await run(prices)).toBe(false);
  expect(await rowsOf("prices")).toEqual([
    { status: "ok", error: null, version: day(2), stats: { game: "magic", linked: 2, prices: 2 } },
    { status: "ok", error: null, version: day(1), stats: { game: "magic", linked: 2, prices: 1 } },
    { status: "ok", error: null, version: day(1), stats: { game: "pokemon", linked: 2, prices: 2 } },
  ]);
  expect(asked).toHaveLength(2);
  const loaded = await current();
  expect(new Set(loaded)).toEqual(new Set([
    { id: bolt.normal, price: "1.50", on: day(1) }, { id: bolt.foil, price: "2.00", on: day(2) },
    { id: vulpix.normal, price: "3.00", on: day(1) }, { id: vulpix.reverse, price: "4.00", on: day(1) },
  ]));
  expect(await due()).toEqual([day(2)]); // the deleted account too

  // nothing is new, so nothing is asked, written or marked
  await run(prices);
  expect([(await rowsOf("prices")).length, asked.length]).toEqual([3, 2]);
  // a file that arrives late marks its day, and does not replace a later price
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await saveDay("magic", 4, { 10: [9, 9] });
  await run(prices);
  expect([await current(), await due()]).toEqual([loaded, [day(4)]]);
  // by hand, again from a day
  await run(prices, ["--from", day(1)]);
  expect((await rowsOf("prices")).slice(4).map(({ version, stats }) => [version, stats.game])).toEqual([[day(1), "magic"], [day(1), "pokemon"]]);
  expect(await current()).toEqual(loaded);
  for (const words of [["--from"], ["--from", "yesterday"], ["--from", day(1), day(0)], ["magic"]]) await expect(run(prices, words)).rejects.toThrow(WrongWords);
});

test("the service names the files that are due", async () => {
  await saveDay("magic", 2, { 10: 1 });
  await saveDay("magic", 1, { 10: 2 });
  await run(prices, [`${day(1)}/magic`]);
  expect((await rowsOf("prices")).map(({ version }) => version)).toEqual([day(1)]);
});

test.each([["cut", /unexpected end of file/], ["renamed", /no column trend/], ["empty", /no prices/]] as const)("a file that is %s writes nothing and waits for a good copy", async (broken, reason) => {
  await saveDay("magic", 2, { 10: [1, 2] }, broken);
  await saveDay("magic", 1, { 10: [3, 4] });
  expect(await run(prices)).toBe(true);
  expect(await rowsOf("prices")).toMatchObject([{ status: "failed", version: day(2), error: expect.stringMatching(reason), stats: { game: "magic" } }, { status: "ok", version: day(1) }]);
  expect([(await current()).map(({ on }) => on), await due()]).toEqual([[day(1), day(1)], [day(1)]]);
  await saveDay("magic", 2, { 10: [1, 2] });
  expect(await run(prices)).toBe(false);
  expect([(await rowsOf("prices")).at(-1), await due()]).toMatchObject([{ status: "ok", version: day(2) }, [day(2)]]);
});

test.each([["does not answer", 404], ["answers with something else", '{"products":[]}']] as const)("without a new list the files of that game wait: it %s", async (_, answer) => {
  await saveSingles("magic", [10]);
  await saveDay("magic", 2, { 10: 1 });
  await saveDay("magic", 1, { 10: 2 });
  await saveDay("pokemon", 1, { 20: 3 });
  sourcesAnswer((address) => (address.endsWith("products_singles_1.json") ? answer : singles([20])));
  expect(await run(prices)).toBe(true);
  expect((await rowsOf("prices")).map(({ status }) => status)).toEqual(["failed", "failed", "ok"]);
  expect((await current()).map(({ id }) => id)).toEqual([vulpix.normal]);
  expect(await savedSingles("magic")).toEqual(new Set(["10"])); // the old one stays, for the value
  sourcesAnswer(() => singles([10]));
  expect(await run(prices)).toBe(false);
  expect((await rowsOf("prices")).slice(3).map(({ status, version }) => [status, version])).toEqual([["ok", day(2)], ["ok", day(1)]]);
});

test("a stop closes the file at work and leaves the others for the next time, without a row", async () => {
  await saveDay("magic", 2, { 10: 1 });
  await saveDay("magic", 1, { 10: 2 });
  const stop = new AbortController();
  sourcesAnswer(() => {
    stop.abort(new Error("stopped before the end"));
    return singles([10]);
  });
  await expect(run(prices, [], stop.signal)).rejects.toThrow("stopped before the end");
  expect((await rowsOf("prices")).filter(({ status }) => status === "ok")).toEqual([]);
  expect((await rowsOf("prices")).length).toBeLessThan(2);
});
