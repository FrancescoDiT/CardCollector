// How long the expansions, the bell and the calendar take with 10,000 kinds of owned copies, and with a set as large as "The List" of Magic (5,740 numbers). The limits are in
// "Speed" of 01-architecture.md: 200 ms for a page and 100 for a writing.
import { beforeAll, describe, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import * as notices from "@/server/notices/notices.ts";
import { writeSetNotices } from "@/server/notices/write.ts";
import { nearestToComplete } from "@/server/sets/progress.ts";
import { setRows } from "@/server/sets/rows.ts";
import * as sets from "@/server/sets/sets.ts";
import { self } from "@/server/subject.ts";
import { asOwner } from "./cards.ts";
import { call, done, mario } from "./help.ts";
import { quick, quickAndBack, timed, within } from "./times.ts";

/** The missing cards of the largest set are more than 5,000 wishes at once, and take a little more than the usual limit. The unit has 118 ms for 3,290 of them. */
const [READING, WRITING, WHOLE] = [200, 100, 500];
let list: string, rare: string, usual: string, coming: string;

const newSet = async (game: string, code: string, days: number) =>
  asOwner(async (owner) => (await owner.query<{ id: string }>(`INSERT INTO catalog.card_set (game_id, slug, code, name, set_type, released_on, first_seen_at)
    SELECT game_id, 'large ' || $2, $2, 'Large ' || $2, 'expansion', current_date + $3::int, now() - interval '400 days' FROM catalog.game WHERE code = $1 RETURNING set_id::text AS id`, [game, code, days])).rows[0]!.id);

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  [list, rare, coming] = [await newSet("magic", "plst", -900), await newSet("yugioh", "RARE", -30), await newSet("magic", "next", 9)];
  await asOwner(async (owner) => {
    await owner.query(`INSERT INTO catalog.printing (game_id, card_id, set_id, rarity_id, collector_number)
      SELECT game_id, card_id, $1, (SELECT (array_agg(rarity_id ORDER BY rarity_id))[1 + n % 4] FROM catalog.rarity r WHERE r.game_id = c.game_id), n
        FROM (SELECT *, row_number() OVER (ORDER BY card_id) AS n FROM catalog.card JOIN catalog.game g USING (game_id) WHERE g.code = 'magic') c WHERE n <= 5740`, [list]);
    // 150 cards in five rarities.
    await owner.query(`INSERT INTO catalog.printing (game_id, card_id, set_id, rarity_id, collector_number)
      SELECT c.game_id, card_id, $1, rarity_id, 'RARE-EN' || lpad(n::text, 3, '0') FROM (SELECT *, row_number() OVER (ORDER BY card_id) AS n FROM catalog.card JOIN catalog.game g USING (game_id) WHERE g.code = 'yugioh') c
        JOIN (SELECT *, row_number() OVER (PARTITION BY game_id ORDER BY rarity_id) AS r FROM catalog.rarity) r ON r.game_id = c.game_id AND r.r <= 5 WHERE n <= 150`, [rare]);
    await owner.query(`INSERT INTO catalog.printing_variant (printing_id, finish) SELECT printing_id, f FROM catalog.printing, unnest('{normal,foil}'::text[]) f
      WHERE set_id = ANY ($1) AND (f = 'normal' OR collector_number ~ '^[0-9]*77$')`, [[list, rare]]);
    await owner.query(`INSERT INTO market.price_current (variant_id, source_id, currency, metric, reference_price, captured_on)
      SELECT variant_id, source_id, 'EUR', 'trend', 0.05 + variant_id % 900 / 100.0, current_date FROM catalog.printing_variant JOIN catalog.printing USING (printing_id), ingest.source s
       WHERE s.code = 'cardmarket' AND set_id = ANY ($1) AND variant_id % 20 > 0`, [[list, rare]]);
    await owner.query("SELECT catalog.refresh_search()");
  });
  await sql`INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
    SELECT ${mario.userId}, variant_id, 'en', 'NM' FROM catalog.printing_variant JOIN catalog.printing USING (printing_id) WHERE set_id IN (${list}, ${rare}) AND variant_id % 19 = 0`.execute(db);
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, 1, 'pack' FROM portfolio.holding h
    WHERE user_id = ${mario.userId} AND NOT EXISTS (SELECT 1 FROM portfolio.movement m WHERE m.holding_id = h.holding_id)`.execute(db);
  usual = (await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.printing WHERE set_id NOT IN (${list}, ${rare}) GROUP BY set_id ORDER BY abs(count(*) - 139), set_id LIMIT 1`.execute(db)).rows[0]!.id;
  // A year of releases around today, all with an unread notice.
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET set_type = 'expansion', released_on = current_date - 200 + set_id::int % 400 WHERE set_id % 9 = 0"));
  await sql`INSERT INTO portfolio.set_notification (user_id, set_id, kind)
    SELECT ${mario.userId}, set_id, CASE WHEN released_on > current_date THEN 'announced' ELSE 'released' END FROM catalog.card_set WHERE released_on > current_date - 100`.execute(db);
  await asOwner((owner) => owner.query("ANALYZE catalog.card_set, catalog.printing, catalog.printing_variant, market.price_current, portfolio.holding, portfolio.movement, portfolio.set_notification"));
}, 300_000);

const dollars = { ...mario, currency: "USD" } as const;
const small = { ...mario, language: "it" } as const;
const ofSet = (name: string, setId: () => string): [string, () => Promise<unknown>][] => [
  [`the page of ${name}`, async () => done(await sets.one(mario, { setId: setId() }))],
  ...(["place", "version"] as const).flatMap((countBy): [string, () => Promise<unknown>][] => [
    [`the completion of ${name} by ${countBy}`, async () => done(await sets.completion(mario, { setId: setId(), countBy }))],
    [`the checklist of ${name} by ${countBy}`, async () => done(await sets.checklist(small, { setId: setId(), countBy, page: 2 }))],
    [`what is missing of ${name} by ${countBy}`, async () => done(await sets.missing(mario, { setId: setId(), countBy }))],
  ]),
];
const readings: [string, () => Promise<unknown>][] = [
  ["the numbers of the two lists", async () => done(await sets.counts(mario, {}))],
  ["the list", async () => done(await sets.list(mario, { part: "released" }))],
  ["page 20 of the list", async () => done(await sets.list(mario, { part: "released", page: 20 }))],
  ["two words in the list", async () => done(await sets.list(small, { part: "released", search: "set magic" }))],
  ["the list of the owned ones", async () => done(await sets.list(mario, { part: "released", ownedOnly: true }))],
  ["the progress", async () => done(await sets.progress(mario, {}))],
  ["the progress in dollars", async () => done(await sets.progress(dollars, {}))],
  ["the progress of one game", async () => done(await sets.progress(mario, { game: "magic" }))],
  ["the most complete ones for the overview", () => nearestToComplete(self(mario), mario, null, 4)],
  ["the next ones for the overview", () => setRows(self(mario), mario, { game: null, part: "coming", mainOnly: true }, 4)],
  ...ofSet("a usual set", () => usual),
  ...ofSet("a set with five rarities", () => rare),
  ...ofSet("the largest set", () => list),
  ["what is missing of the largest set in dollars", async () => done(await sets.missing(dollars, { setId: list }))],
  ["the bell", async () => done(await notices.list(mario, {}))],
  ["the bell of one game", async () => done(await notices.list(mario, { game: "magic" }))],
  ["the number on the bell", async () => done(await notices.unread(mario, {}))],
  ["the window of the calendar", async () => done(await notices.calendar(mario, {}))],
  ["the calendar", async () => {
    const answer = done(await notices.downloadCalendar(mario, { games: "yugioh,pokemon,magic", lang: "it" }, new Request("http://localhost/"))).data as Response;
    expect((await answer.text()).match(/BEGIN:VEVENT/g)!.length).toBeGreaterThan(100);
  }],
];

const wishesFor = (count: number) => sql`
  INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id)
  SELECT ${mario.userId}, printing_id, CASE WHEN printing_id % 2 = 0 THEN min(variant_id) END FROM catalog.printing_variant JOIN catalog.printing USING (printing_id)
   WHERE set_id = ${list} GROUP BY printing_id ORDER BY md5(printing_id::text) LIMIT ${count}`.execute(db);

type Answer = { ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string } };
const writings: [string, () => Promise<Answer>, number][] = [
  ["a reminder", () => sets.remind(mario, call({ setId: coming, on: true })), WRITING],
  ["the missing cards of a usual set", () => sets.wishMissing(mario, call({ setId: usual })), WRITING],
  ["the missing cards of a set with five rarities", () => sets.wishMissing(mario, call({ setId: rare })), WRITING],
  ["every version of a set with five rarities", () => sets.wishMissing(mario, call({ setId: rare, countBy: "version" })), WRITING],
  ["the missing cards of the largest set", () => sets.wishMissing(mario, call({ setId: list })), WHOLE],
  ["every version of the largest set", () => sets.wishMissing(mario, call({ setId: list, countBy: "version" })), WHOLE],
];

// PostgreSQL does not know how many wishes will come, and a wrong form of the query was slower with a few than with many.
describe.each([13, 2000])("with %i wishes", (count) => {
  beforeAll(async () => {
    await sql`DELETE FROM portfolio.wishlist_item WHERE user_id = ${mario.userId}`.execute(db);
    await wishesFor(count);
    await asOwner((owner) => owner.query("ANALYZE portfolio.wishlist_item"));
  });

  test.each(readings)("%s", (name, read) => quick(READING, name, read));

  test.each(writings)("%s, and back", (name, write, limit) => quickAndBack(limit, name, write));
});

test("the notices of ten days for everybody, and all of them read", async () => {
  const [writes, reads]: [number[], number[]] = [[], []];
  for (let i = 0; i < 6; i++) {
    await sql`DELETE FROM portfolio.set_notification`.execute(db);
    await timed(writes, async () => expect(await writeSetNotices(db, new Date(Date.now() - 10 * 86_400_000).toISOString())).toBeGreaterThan(0));
    const { released, coming, announced } = done(await notices.list(mario, {})).data;
    await timed(reads, async () => done(await notices.markRead(mario, call({ keys: [...released, ...coming, ...announced].map(({ key }) => key) }))));
  }
  await within(WRITING, "the notices of ten days written", writes);
  await within(WRITING, "all the notices read", reads);
});
