// The alerts and the limits of the wishes that the prices reach (WU-11, step 9).
import { beforeEach, expect, test } from "vitest";
import { alerts } from "@/jobs/alerts/alerts.ts";
import { prices } from "@/jobs/prices/prices.ts";
import { writeLinks } from "@/jobs/prices/links.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner, version } from "../../server/cards.ts";
import { mario } from "../../server/help.ts";
import { rowsOf, run, sourcesAnswer } from "../prices/run.ts";
import { day, forgetDays, saveDay, singles } from "../prices/saved.ts";

const bolt = await version("fin 116", "normal");
const vulpix = await version("MEW 037", "normal");
beforeEach(async () => {
  await asOwner((owner) => owner.query("TRUNCATE portfolio.price_alert, portfolio.wishlist_item, market.price_current, market.product_ref, ingest.sync_run CASCADE"));
  await forgetDays();
  sourcesAnswer(() => singles([10, 20]));
  await db.transaction().execute(async (trx) => {
    await writeLinks(trx, "cardmarket", "magic", [{ variantId: bolt.variantId, externalId: "10" }]);
    await writeLinks(trx, "cardmarket", "pokemon", [{ variantId: vulpix.variantId, externalId: "20" }]);
  });
  for (const { variantId, printingId } of [bolt, vulpix]) {
    await sql`INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) VALUES (${mario.userId}, ${variantId}, 'below', 5, 'EUR')`.execute(db);
    await sql`INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, max_price, currency) VALUES (${mario.userId}, ${printingId}, ${variantId}, 5, 'EUR')`.execute(db);
  }
});

/** What was reached: the alert and the wish of a version, each with day and price. */
const reached = async ({ variantId }: { variantId: string }) =>
  (await sql<{ on: string | null; price: string | null }>`
    SELECT triggered_on::text AS on, triggered_price AS price FROM portfolio.price_alert WHERE variant_id = ${variantId} AND is_active = (triggered_on IS NULL)
     UNION ALL SELECT triggered_on::text, triggered_price FROM portfolio.wishlist_item WHERE variant_id = ${variantId}`.execute(db)).rows;
const twice = (on: string | null, price: string | null) => [{ on, price }, { on, price }];
async function load() {
  await run(prices);
  expect(await run(alerts)).toBe(false);
  return (await rowsOf("alerts")).at(-1)!.stats.reached;
}

test("at five euros or less, only once, also when the file of a game arrives after the others", async () => {
  await saveDay("magic", 2, { 10: 5.01 });
  await saveDay("pokemon", 2, { 20: 9 });
  expect(await load()).toBe(0);
  await saveDay("magic", 1, { 10: 5 });
  await saveDay("magic", 0, { 10: 4 });
  await saveDay("pokemon", 1, { 20: 4.5 }); // the one of today is not there yet
  expect(await load()).toBe(4);
  expect([await reached(bolt), await reached(vulpix)]).toEqual([twice(day(0), "4.00"), twice(day(1), "4.50")]);
  await saveDay("pokemon", 0, { 20: 3 });
  expect(await load()).toBe(0);
  expect([await reached(bolt), await reached(vulpix)]).toEqual([twice(day(0), "4.00"), twice(day(1), "4.50")]);
});

test("a broken newest file leaves the day before to compare", async () => {
  await saveDay("magic", 1, { 10: 5 });
  await saveDay("magic", 0, { 10: 1 }, "cut");
  expect(await load()).toBe(2);
  expect([await reached(bolt), await reached(vulpix)]).toEqual([twice(day(1), "5.00"), twice(null, null)]);
});

test("when PostgreSQL stops it to let somebody else go on, it tries again", async () => {
  await saveDay("magic", 0, { 10: 1 });
  await run(prices);
  // A sequence keeps its number also after an error, so only the first times are refused.
  const refuse = (times: number) => asOwner((owner) => owner.query(`
    DROP SEQUENCE IF EXISTS public.tries; CREATE SEQUENCE public.tries; GRANT USAGE ON SEQUENCE public.tries TO PUBLIC;
    CREATE OR REPLACE FUNCTION public.refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF nextval('public.tries') <= ${times} THEN RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01'; END IF; RETURN NEW; END $$;
    CREATE OR REPLACE TRIGGER refuse BEFORE UPDATE ON portfolio.price_alert FOR EACH ROW EXECUTE FUNCTION public.refuse();`));
  await refuse(100);
  expect(await run(alerts)).toBe(true);
  expect(await rowsOf("alerts")).toMatchObject([{ status: "failed", error: "deadlock detected" }]);
  await refuse(2);
  expect(await run(alerts)).toBe(false);
  expect(await reached(bolt)).toEqual(twice(day(0), "1.00"));
});
