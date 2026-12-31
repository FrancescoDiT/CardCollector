// The price and the name of a card, against the rules of the database and against small cases with a known answer.
import { expect, test, vi } from "vitest";
import type { z } from "zod";
import { SetBrief } from "@/contracts/cards-in-common.ts";
import { db, sql } from "@/server/db.ts";
import { cardName, setBrief } from "@/server/sql/name.ts";
import { amount, priceOf, priceOn, total } from "@/server/sql/price.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";
import { mario, viewer } from "./help.ts";
import { daysBefore, forNothing, snapshotOn, today, valueOn } from "./value.help.ts";

// These tests write prices, which the app has no right to do. Before the imports, because db.ts reads the address when it is loaded.
vi.hoisted(() => (process.env.DATABASE_URL = process.env.OWNER_DATABASE_URL));

test("random prices with many sources, languages, conditions, currencies and holes: the same rule as the daily program", () =>
  forNothing(async (trx) => {
    await sql`SELECT setseed(0.42)`.execute(trx);
    const { rows: [user] } = await sql<{ id: string }>`INSERT INTO portfolio.app_user (username) VALUES ('trial_prices') RETURNING user_id AS id`.execute(trx);
    const who = viewer(user!.id);
    await sql`
      WITH v AS (SELECT variant_id, row_number() OVER () AS n FROM (SELECT variant_id FROM catalog.printing_variant ORDER BY random() LIMIT 40) x),
      h AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
            SELECT ${who.userId}, variant_id, (ARRAY['en','it'])[1 + n % 2], (ARRAY['NM','EX','PL'])[1 + n % 3] FROM v RETURNING holding_id)
      INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1 + (random() * 3)::int, 'pack', current_date - 400 FROM h`.execute(trx);
    const mine = sql`(SELECT variant_id FROM portfolio.holding WHERE user_id = ${who.userId})`;
    await sql`DELETE FROM market.price_history WHERE variant_id IN ${mine}`.execute(trx);
    await sql`DELETE FROM market.price_current WHERE variant_id IN ${mine}`.execute(trx);
    // A few prices for each version, on days far apart, so that some are older than 60 days.
    await sql`
      INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, lang_code, condition_code, metric, reference_price)
      SELECT v.variant_id, s.source_id, current_date - (random() * 300)::int, (ARRAY['EUR','USD'])[1 + (random() * 1.4)::int % 2],
             (ARRAY[NULL,'en','it'])[1 + (random() * 2)::int], (ARRAY[NULL,'NM','EX'])[1 + (random() * 2)::int], 'trend', round((random() * 100 + 0.01)::numeric, 2)
        FROM ${mine} v, unnest('{6,7,8}'::smallint[]) s (source_id), generate_series(1, 9) ON CONFLICT DO NOTHING`.execute(trx);
    await sql`
      INSERT INTO market.price_current (variant_id, source_id, currency, lang_code, condition_code, metric, reference_price, captured_on)
      SELECT DISTINCT ON (variant_id, source_id, currency, lang_code, condition_code) variant_id, source_id, currency, lang_code, condition_code, metric, reference_price, captured_on
        FROM market.price_history WHERE variant_id IN ${mine} ORDER BY variant_id, source_id, currency, lang_code, condition_code, captured_on DESC`.execute(trx);
    let withPrice = 0;
    let without = 0;
    for (const priceSourceId of [null, 6, 7]) {
      await sql`UPDATE portfolio.app_user SET price_source_id = ${priceSourceId} WHERE user_id = ${who.userId}`.execute(trx);
      for (let days = 0; days < 330; days += 7) {
        const saved = await snapshotOn(trx, who, daysBefore(days));
        const read = await valueOn(trx, { ...who, priceSourceId }, daysBefore(days));
        expect(read).toEqual(saved);
        for (const { priced, copies } of read) {
          withPrice += priced;
          without += copies - priced;
        }
        if (days === 0) expect(await valueOn(trx, { ...who, priceSourceId }, today, true)).toEqual(saved);
      }
    }
    // Both kinds are there, otherwise the test says nothing.
    expect(withPrice).toBeGreaterThan(1000);
    expect(without).toBeGreaterThan(1000);
  }), 60_000);

test("a price is good for sixty days, and says its day", () =>
  forNothing(async (trx) => {
    const { rows: [version] } = await sql<{ id: string }>`SELECT variant_id AS id FROM catalog.printing_variant ORDER BY 1 LIMIT 1`.execute(trx);
    const id = sql`${version!.id}::bigint`;
    await sql`DELETE FROM market.price_history WHERE variant_id = ${id}`.execute(trx);
    await sql`DELETE FROM market.price_current WHERE variant_id = ${id}`.execute(trx);
    const of = async (day: string) => (await sql`SELECT eur, day FROM ${priceOn(self(mario), sql`${day}::date`, id)} AS p`.execute(trx)).rows[0];
    const now = async () => (await sql`SELECT eur, day FROM ${priceOf(self(mario), id)} AS p`.execute(trx)).rows;
    expect([await of(today), await now()]).toEqual([{ eur: null, day: null }, []]);
    for (const [days, found] of [[59, true], [60, false]] as const) {
      const row = sql`(variant_id, source_id, captured_on, currency, metric, reference_price) VALUES (${id}, 6, current_date - ${days}::int, 'EUR', 'trend', 12.5)`;
      await sql`INSERT INTO market.price_history ${row}`.execute(trx);
      await sql`INSERT INTO market.price_current ${row}`.execute(trx);
      const price = { eur: "12.50", day: daysBefore(days) };
      expect([await of(today), await now()]).toEqual(found ? [price, [price]] : [{ eur: null, day: null }, []]);
      expect(await of(daysBefore(days))).toEqual(price);
      expect(await of(daysBefore(days + 1))).toEqual({ eur: null, day: null });
      await sql`DELETE FROM market.price_history WHERE variant_id = ${id}`.execute(trx);
      await sql`DELETE FROM market.price_current WHERE variant_id = ${id}`.execute(trx);
    }
  }));

test("amounts in the currency of who looks, with the rate of the day", async () => {
  const dollars: Viewer = { ...mario, currency: "USD" };
  const { rows: [rate] } = await sql<{ now: string; then: string }>`
    SELECT (SELECT rate FROM market.exchange_rate WHERE quote = 'USD' AND rate_on <= current_date ORDER BY rate_on DESC LIMIT 1) AS now,
           (SELECT rate FROM market.exchange_rate WHERE quote = 'USD' AND rate_on <= current_date - 100 ORDER BY rate_on DESC LIMIT 1) AS then`.execute(db);
  const before = sql`'2000-01-01'::date`; // no rate
  const rows = sql`(VALUES (2, 1.005), (1, NULL), (3, 10)) AS r (copies, eur)`;
  const { rows: [read] } = await sql<Record<string, unknown>>`
    SELECT ${amount(mario, sql`0.5::numeric`)} AS half, ${amount(mario, sql`NULL::numeric`)} AS none, ${amount(dollars, sql`100::numeric`)} AS now,
           ${amount(dollars, sql`100::numeric`, sql`current_date - 100`)} AS then, ${amount(dollars, sql`100::numeric`, before)} AS "noRate",
           ${amount(mario, sql`100::numeric`, sql`current_date`, sql`'USD'`)} AS typed, ${amount(dollars, sql`7.1::numeric`, before, sql`'USD'`)} AS same`.execute(db);
  expect(read).toEqual({
    half: "0.50", none: null, now: (100 * Number(rate!.now)).toFixed(2), then: (100 * Number(rate!.then)).toFixed(2), noRate: null,
    typed: (100 / Number(rate!.now)).toFixed(2), same: "7.10",
  });
  const sum = async (who: Viewer, day = sql`current_date`, where = sql`true`) =>
    (await sql<{ t: unknown }>`SELECT ${total(who, sql`copies`, sql`eur`, day)} AS t FROM ${rows} WHERE ${where}`.execute(db)).rows[0]!.t;
  expect(await sum(mario)).toEqual({ value: "32.01", priced: 5, unpriced: 1 });
  expect(await sum(dollars)).toEqual({ value: (32.01 * Number(rate!.now)).toFixed(2), priced: 5, unpriced: 1 });
  expect(await sum(dollars, before)).toEqual({ value: "0.00", priced: 0, unpriced: 6 });
  expect(await sum(mario, undefined, sql`false`)).toEqual({ value: "0.00", priced: 0, unpriced: 0 });
});

test("a name is in the language of the interface when the source has it, otherwise in English", async () => {
  const italian: Viewer = { ...mario, language: "it" };
  const one = async (translated: boolean) =>
    (await sql<{ id: string; en: string; it: string | null }>`
      SELECT c.card_id AS id, c.name AS en, i.name AS it FROM catalog.card c LEFT JOIN catalog.card_i18n i ON i.card_id = c.card_id AND i.lang_code = 'it'
       WHERE (i.name IS NOT NULL) = ${translated} ORDER BY 1 LIMIT 1`.execute(db)).rows[0]!;
  const name = async (who: Viewer, id: string) => (await sql<{ name: unknown }>`SELECT ${cardName(who, "c")} AS name FROM catalog.card c WHERE card_id = ${id}`.execute(db)).rows[0]!.name;
  const [both, english] = [await one(true), await one(false)];
  expect(await name(italian, both.id)).toEqual({ text: both.it, lang: "it" });
  expect(await name(mario, both.id)).toEqual({ text: both.en, lang: "en" });
  expect(await name(italian, english.id)).toEqual({ text: english.en, lang: "en" });

  const { rows } = await sql<{ set: z.input<typeof SetBrief> }>`SELECT ${setBrief(italian, "e")} AS set FROM catalog.card_set e`.execute(db);
  for (const { set } of rows) expect(SetBrief.safeParse(set).error).toBeUndefined();
  const names = rows.map(({ set }) => set.name);
  expect(names).toContainEqual({ text: "La Leggenda del Drago Bianco Occhi Blu", lang: "it" });
  expect(names).toContainEqual({ text: "Skyridge", lang: "en" });
});
