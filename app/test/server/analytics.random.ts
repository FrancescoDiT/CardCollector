// A binder with random movements and prices, and its change computed copy by copy from the same data, without SQL (WU-51, step 4). In what comes back there is what is wrong.
import { db, sql } from "@/server/db.ts";
import { ask, saveEvenings } from "./analytics.help.ts";
import { asOwner } from "./cards.ts";
import { forget, newPerson } from "./help.ts";

const [NEAR, PLAYED] = ["NM", "PL"] as const;
type Kind = { variantId: string; lang: "it" | "en"; condition: typeof NEAR | typeof PLAYED };
type Price = { variantId: string; source: number; currency: "EUR" | "USD"; lang: string | null; condition: string | null; ago: number; price: number };
/** A copy, with the day on which it came in and the one on which it left, in days ago. */
type Copy = { kind: Kind; from: number; until: number | null };

const HISTORY = 200;
const isNear = (a: number, b: number) => Math.abs(a - b) < 0.021; // each of the two numbers is rounded, and the evenings of the chart are rounded for each game

export async function randomBinder(seed: number): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const one = <T>(of: readonly T[]) => of[below(of.length)]!;

  // ---------- the data ----------

  const { rows: cards } = await sql<{ id: string }>` -- three of each game
    SELECT variant_id::text AS id FROM (
      SELECT v.variant_id, row_number() OVER (PARTITION BY p.game_id ORDER BY md5(v.variant_id || ' ' || ${seed}::int)) AS n FROM catalog.printing_variant v JOIN catalog.printing p USING (printing_id)) x
     WHERE n <= 3 ORDER BY 1`.execute(db);
  const priceSourceId = one([null, null, 6, 7]);
  const who = { ...(await newPerson()), priceSourceId, currency: one(["EUR", "USD"] as const) };
  await sql`UPDATE portfolio.app_user SET price_source_id = ${priceSourceId} WHERE user_id = ${who.userId}`.execute(db);

  const prices: Price[] = [];
  /** In some binders the price of a version never changes: then nothing can come from the prices. */
  const still = seed % 5 === 0;
  if (still) who.currency = "EUR";
  for (const { id: variantId } of cards) {
    const always = 1 + below(5000) / 100;
    for (const source of still ? [6] : [6, 7]) {
      const series = { variantId, source, currency: still ? ("EUR" as const) : one(["EUR", "EUR", "USD"] as const), lang: still ? null : one([null, null, "it"]), condition: still ? null : one([null, null, NEAR]) };
      let ago = below(HISTORY + 60);
      while (ago >= 0) {
        prices.push({ ...series, ago, price: still ? always : 1 + below(5000) / 100 });
        ago -= one([1, 1, 2, 5, 30, 59, 60, 61, 80]);
      }
    }
  }
  const copies: Copy[] = [];
  for (const { id: variantId } of cards)
    for (const [lang, condition] of [["it", NEAR], ["en", PLAYED]] as const) {
      const kind: Kind = { variantId, lang, condition };
      for (let i = below(6); i > 0; i--) {
        const from = below(3) === 0 ? below(4) : below(HISTORY);
        copies.push({ kind, from, until: below(2) === 0 ? below(from + 1) : null });
      }
    }
  await write(who.userId, prices, copies);
  await saveEvenings(who);

  // ---------- the calculation ----------

  const { rows: rates } = await sql<{ ago: number; rate: string }>`SELECT (current_date - rate_on)::int AS ago, rate FROM market.exchange_rate WHERE quote = 'USD'`.execute(db);
  const dollar = new Map(rates.map(({ ago, rate }) => [ago, Number(rate)]));
  const toEuro = ({ price, currency }: Price, ago: number) => (currency === "EUR" ? price : price / dollar.get(ago)!);
  const shown = (euro: number, ago: number) => (who.currency === "EUR" ? euro : euro * dollar.get(ago)!);

  const isSource = (price: Price) => Number(price.source === who.priceSourceId);
  const finest = (a: Price, b: Price) => Number(b.lang !== null) - Number(a.lang !== null) || Number(b.condition !== null) - Number(a.condition !== null) || a.source - b.source;
  const pricesOf = ({ variantId, lang, condition }: Kind) =>
    prices.filter((price) => price.variantId === variantId && (price.lang ?? lang) === lang && (price.condition ?? condition) === condition);
  /** In euro on an evening. */
  const priceOn = (kind: Kind, evening: number) => {
    const [best] = pricesOf(kind).filter(({ ago }) => ago >= evening && ago < evening + 60).sort((a, b) => isSource(b) - isSource(a) || a.ago - b.ago || finest(a, b));
    return best ? toEuro(best, evening) : null;
  };

  const problems: string[] = [];
  const check = (what: string, is: number, should: number, near = isNear) => {
    if (!near(is, should)) problems.push(`${what} is ${is} and should be ${should}`);
  };
  const same = (a: number, b: number) => a === b;
  const day = (ago: number) => new Date(Date.parse(who.today) - ago * 86_400_000).toISOString().slice(0, 10);

  for (const [askedFrom, askedTo] of [[29, 0], [6, 0], [364, 0], [below(HISTORY), 0], [40 + below(80), below(40)], [below(3), below(3)]] as const) {
    const answers = ask(who);
    const question = { period: { from: day(askedFrom), to: day(askedTo) } };
    const [headline, value, added, kinds, spent, mix] = await Promise.all([
      answers.headline(question), answers.value(question), answers.added(question), answers.kinds(question), answers.spent(question), answers.mix(question)]);
    const agoOf = (date: string) => Math.round((Date.parse(who.today) - Date.parse(date)) / 86_400_000);
    const [base, end] = [agoOf(headline.period.base), agoOf(headline.period.to)];

    /** The euro of one copy that came in or left on a day, with that day. */
    const moved = (kind: Kind, on: number): [euro: number, ago: number] => {
      const price = priceOn(kind, on);
      if (price !== null) return [price, on];
      const [next] = pricesOf(kind).filter(({ ago }) => ago < on && ago >= end && ago > 0).sort((a, b) => b.ago - a.ago || isSource(b) - isSource(a) || finest(a, b));
      return next ? [toEuro(next, next.ago), next.ago] : [priceOn(kind, end) ?? 0, end];
    };
    const there = ({ from, until }: Copy, evening: number) => from >= evening && (until === null || until < evening);
    let [cameIn, before, after, countBefore, countAfter] = [0, 0, 0, 0, 0];
    for (const copy of copies) {
      const { kind, from, until } = copy;
      if (from < end) continue; // it came later
      if (there(copy, base)) {
        const price = priceOn(kind, base);
        [before, countBefore] = [before + shown(price ?? 0, base), countBefore + 1];
        if (price === null) cameIn += shown(...moved(kind, base));
      } else if (from < base) cameIn += shown(...moved(kind, from));
      if (until !== null && until < base && until >= end) cameIn -= shown(...moved(kind, until));
      const last = priceOn(kind, end);
      if (there(copy, end)) [after, countAfter] = [after + shown(last ?? 0, end), countAfter + 1];
      // No price any more at the end: it goes away on the last evening on which one was good
      if (last === null) {
        const [old] = pricesOf(kind).filter(({ ago }) => ago >= end && ago < base + 60).sort((a, b) => a.ago - b.ago || isSource(b) - isSource(a) || finest(a, b));
        if (old && there(copy, old.ago - 59)) cameIn -= shown(toEuro(old, old.ago - 59), old.ago - 59);
      }
    }

    const about = `${askedFrom}-${askedTo} (${base}-${end}) in ${who.currency}:`;
    const [amount, fromCards, fromPrices] = headline.change === null ? [0, 0, 0] : [headline.change.amount, headline.change.fromCards, headline.change.fromPrices].map(Number) as [number, number, number];
    check(`${about} the value`, Number(headline.value.value), after);
    check(`${about} the copies`, headline.copies, countAfter, same);
    if (headline.start) {
      check(`${about} the start`, Number(headline.start.value.value), before);
      check(`${about} the copies at the start`, headline.start.copies, countBefore, same);
      check(`${about} what the cards gave`, fromCards, cameIn);
      if (still) check(`${about} prices that never moved gave`, fromPrices, 0);
    }
    check(`${about} the two parts`, Math.round(fromCards * 100) + Math.round(fromPrices * 100), Math.round(amount * 100), same);
    check(`${about} copies less copies`, headline.copies - headline.added + headline.removed, headline.start?.copies ?? headline.copies, same);

    // The other blocks say the same
    const sum = (numbers: number[]) => numbers.reduce((all, n) => all + n, 0);
    check(`${about} the columns`, sum(added.columns.map(({ total }) => total)), headline.added, same);
    check(`${about} the kinds in`, sum(kinds.kinds.map((kind) => kind.added)), headline.added, same);
    check(`${about} the kinds out`, sum(kinds.kinds.map(({ removed }) => removed)), headline.removed, same);
    check(`${about} the copies paid or not`, spent.all.copies + spent.all.noPrice + spent.all.notRecorded, headline.copies, same);
    check(`${about} the copies without a price`, mix.unpriced, headline.value.unpriced, same);
    check(`${about} the last point`, Number(value.points.at(-1)!.total ?? 0), Number(headline.value.value));
    if (headline.start) check(`${about} the first point`, Number(value.points[0]!.total ?? 0), Number(headline.start.value.value));
  }
  await forget(who);
  return problems;
}

async function write(userId: string, prices: Price[], copies: Copy[]) {
  await asOwner(async (owner) => {
    const variants = [[...new Set([...prices, ...copies.map(({ kind }) => kind)].map(({ variantId }) => variantId))]];
    for (const table of ["price_history", "price_current"]) await owner.query(`DELETE FROM market.${table} WHERE variant_id = ANY ($1)`, variants);
    const rows = `SELECT r."variantId" AS variant_id, r.source AS source_id, current_date - r.ago AS captured_on, r.currency, r.lang AS lang_code, r.condition AS condition_code, 'trend' AS metric, r.price AS reference_price
      FROM jsonb_to_recordset($1) r ("variantId" bigint, source smallint, currency char(3), lang text, condition text, ago int, price numeric)`;
    const names = "variant_id, source_id, captured_on, currency, lang_code, condition_code, metric, reference_price";
    await owner.query(`INSERT INTO market.price_history (${names}) SELECT ${names} FROM (${rows}) x WHERE captured_on < current_date`, [JSON.stringify(prices)]); // today's comes with the daily program
    await owner.query(`INSERT INTO market.price_current (${names}) SELECT DISTINCT ON (variant_id, source_id) ${names} FROM (${rows}) x ORDER BY variant_id, source_id, captured_on DESC`, [JSON.stringify(prices)]);
  });
  const moves = copies.flatMap(({ kind, from, until }) => [{ ...kind, ago: from, delta: 1 }, ...(until === null ? [] : [{ ...kind, ago: until, delta: -1 }])]);
  await sql`
    WITH move AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(moves)}::jsonb) r ("variantId" bigint, lang text, condition text, ago int, delta int)),
    mine AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) SELECT DISTINCT ${userId}::bigint, "variantId", lang, condition FROM move RETURNING holding_id, variant_id, lang_code, condition_code)
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on)
    SELECT holding_id, delta, CASE WHEN delta > 0 THEN 'pack' ELSE 'sale' END, current_date - ago FROM move JOIN mine ON (variant_id, lang_code, condition_code) = ("variantId", lang, condition)
     ORDER BY ago DESC, delta DESC`.execute(db);
}
