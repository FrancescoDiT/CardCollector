// The notices that the daily job writes: who gets one, only once, also after days without a run (WU-49, step 7).
import { beforeEach, expect, test } from "vitest";
import { notices } from "@/jobs/notices/notices.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import type { Set as Expansion } from "../../database/catalogue.ts";
import { addCards, asOwner } from "../../server/cards.ts";
import { forget } from "../../server/help.ts";
import { newPerson } from "../prices/people.ts";
import { rowsOf, run } from "../prices/run.ts";

let who: Viewer;
beforeEach(async () => {
  // The catalogue was loaded long ago, and nothing of it is news.
  await asOwner(async (owner) => {
    await owner.query("DELETE FROM catalog.card_set WHERE slug LIKE 'new %'");
    await owner.query("UPDATE catalog.card_set SET first_seen_at = now() - interval '300 days', released_on = '2010-01-01'");
    await owner.query("TRUNCATE ingest.sync_run CASCADE");
  });
  who = await newPerson();
  return () => forget(who);
});

const set = (game: Expansion["game"], slug: string, released: Expansion["released"], type?: string): Expansion => ({ game, code: slug, slug: `new ${slug}`, name: slug, released, type, cards: [] });
/** Runs the job, and answers how many rows it says to have written. */
async function written(): Promise<number> {
  expect(await run(notices)).toBe(false);
  return (await rowsOf("notices")).at(-1)!.stats.written as number;
}
/** What a person has received, "announced TMRW", in order. */
const noticesOf = async ({ userId }: Viewer) =>
  (await sql<{ line: string }>`SELECT n.kind || ' ' || s.code AS line FROM portfolio.set_notification n JOIN catalog.card_set s USING (set_id)
    WHERE user_id = ${userId} AND s.slug LIKE 'new %'`.execute(db)).rows.map(({ line }) => line).sort();
/** As if every run until now, and what they saw, were some days older. */
const daysPass = (days: number) =>
  asOwner(async (owner) => {
    await owner.query("UPDATE ingest.sync_run SET started_at = started_at - $1 * interval '1 day', finished_at = finished_at - $1 * interval '1 day'", [days]);
    await owner.query("UPDATE catalog.card_set SET first_seen_at = first_seen_at - $1 * interval '1 day', released_on = released_on - $1::int WHERE slug LIKE 'new %'", [days]);
  });
const settings = ({ userId }: Viewer, value: object) => sql`UPDATE portfolio.app_user SET ui_settings = ${JSON.stringify(value)}::jsonb WHERE user_id = ${userId}`.execute(db);
const remind = async ({ userId }: Viewer, slug: string) =>
  sql`INSERT INTO portfolio.set_reminder (user_id, set_id) SELECT ${userId}, set_id FROM catalog.card_set WHERE slug = ${`new ${slug}`}`.execute(db);

test("the first run writes nothing, and then each piece of news is written once", async () => {
  await addCards(set("yugioh", "SEEN", 10), set("magic", "outn", 0, "expansion"));
  expect(await written()).toBe(0);
  await daysPass(1);
  await addCards(set("yugioh", "SOON", 10), set("yugioh", "NODY", null), set("magic", "msoo", 10, "expansion"), set("magic", "prom", 10, "promo"), set("pokemon", "PSOO", 10), set("pokemon", "POUT", -3), set("yugioh", "OLDS", -31));
  await written();
  const received = ["announced NODY", "announced SOON", "announced msoo", "released POUT"];
  expect(await noticesOf(who)).toEqual(received);
  expect(await written()).toBe(0);
  expect(await noticesOf(who)).toEqual(received);
});

test("a set gives a notice on its day, also when some days had no run or one that failed", async () => {
  await addCards(set("yugioh", "DAYA", 1), set("yugioh", "DAYB", 4), set("magic", "dayc", 12, "commander"));
  expect(await written()).toBe(0);
  await daysPass(5);
  // A night that failed moves nothing: the news of those days are of the next run.
  await sql`INSERT INTO ingest.sync_run (source_id, job, started_at, finished_at, status) SELECT source_id, job, now() - interval '1 hour', now(), 'failed' FROM ingest.sync_run WHERE job = 'notices' LIMIT 1`.execute(db);
  await written();
  expect(await noticesOf(who)).toEqual(["released DAYA", "released DAYB"]);
  await daysPass(20);
  await written();
  expect(await noticesOf(who)).toEqual(["released DAYA", "released DAYB", "released dayc"]);
});

test("a switch that is off, a reminder, and a value that nobody understands", async () => {
  const [off, broken] = [await newPerson(), await newPerson()];
  await addCards(set("yugioh", "NEXT", 1), set("yugioh", "WAIT", 1), set("magic", "mprm", 1, "promo"));
  await written();
  await settings(off, { "notice.yugioh.released": false, "notice.yugioh.announced": false });
  await settings(broken, { "notice.yugioh.released": "perhaps", "notice.yugioh.announced": { a: [1] } });
  await remind(off, "WAIT");
  await remind(off, "mprm");
  await daysPass(1);
  await addCards(set("yugioh", "ANNO", 40));
  await written();
  expect(await noticesOf(off)).toEqual(["released WAIT", "released mprm"]);
  const usual = ["announced ANNO", "released NEXT", "released WAIT"];
  expect([await noticesOf(who), await noticesOf(broken)]).toEqual([usual, usual]);
  await forget(off);
  await forget(broken);
});

test("a deleted account gets nothing", async () => {
  await addCards(set("yugioh", "DELE", 1));
  await written();
  await sql`UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = ${who.userId}`.execute(db);
  await daysPass(1);
  await written();
  expect(await noticesOf(who)).toEqual([]);
});

test("the first load of a game is no news, and the next set of it is", async () => {
  expect(await written()).toBe(0);
  await daysPass(1);
  const seen = (when: string) => asOwner((owner) => owner.query(`UPDATE catalog.card_set SET first_seen_at = ${when} WHERE game_id = (SELECT game_id FROM catalog.game WHERE code = 'yugioh')`));
  await seen("now()");
  await addCards(set("yugioh", "LOAD", 5), set("yugioh", "LOUT", -5));
  expect(await written()).toBe(0);
  await daysPass(1);
  await seen("now() - interval '2 days'"); // before the run that has just become a day old
  await addCards(set("yugioh", "THEN", 5));
  await written();
  expect(await noticesOf(who)).toEqual(["announced THEN"]);
});

test("a digital set is never news", async () => {
  await addCards(set("magic", "digi", 1, "expansion"));
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET is_digital = true WHERE slug = 'new digi'"));
  await written();
  await daysPass(1);
  expect(await written()).toBe(0);
});
