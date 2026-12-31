import { expect, test } from "vitest";
import { averagePaid, nothingPaid, paidAfter, steps, type Step } from "@/server/copies/paid.ts";
import { db, sql } from "@/server/db.ts";
import { forget, person } from "./help.ts";

/** What stays at the end. */
const walk = (movements: Step[]) => movements.reduce(paidAfter, nothingPaid);

test("the examples of WU-45, step 13", () => {
  expect(walk([[2, 10], [-1, null]])).toEqual({ copies: 1, cost: 10, unknown: 0 });
  expect(walk([[1, 10], [1, null], [-1, null]])).toEqual({ copies: 1, cost: 10, unknown: 0 });
  expect(walk([[1, 10], [-1, null], [1, 20]])).toEqual({ copies: 1, cost: 20, unknown: 0 });
  expect(averagePaid([[2, 10], [-1, null], [1, 20]])).toBe("15.00");
  expect(averagePaid([[3, null]])).toBeNull();
  expect(averagePaid([[1, 10], [-1, null]])).toBeNull();
});

test("3,000 random histories, against the copies kept one by one", () => {
  let seed = 5;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let history = 0; history < 3000; history++) {
    const movements: Step[] = [];
    let copies: (number | null)[] = []; // each copy with what it had cost, where that is known
    for (let i = 0; i < 12; i++) {
      if (copies.length === 0 || random() < 0.55) {
        const count = 1 + Math.floor(random() * 4);
        const paid = random() < 0.6 ? Math.round(random() * 5000) / 100 : null;
        movements.push([count, paid]);
        copies.push(...Array.from({ length: count }, () => paid));
        const known = copies.filter((cost) => cost !== null);
        const average = known.reduce((sum, cost) => sum + cost, 0) / known.length;
        copies = copies.map((cost) => (cost === null ? null : average));
      } else {
        const count = 1 + Math.floor(random() * copies.length);
        movements.push([-count, null]);
        copies.sort((a, b) => Number(a !== null) - Number(b !== null));
        copies.splice(0, count);
      }
    }
    const { copies: known, cost, unknown } = walk(movements);
    expect(known + unknown).toBe(copies.length);
    expect(unknown).toBe(copies.filter((one) => one === null).length);
    expect(cost).toBeCloseTo(copies.reduce((sum: number, one) => sum + (one ?? 0), 0), 6);
  }
});

test("the movements come in the right order, with the rate of their day", async () => {
  const { who, holdings: [holding] } = await person(1);
  try {
    await sql`DELETE FROM portfolio.movement WHERE holding_id = ${holding}`.execute(db);
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency)
      SELECT ${holding}, m.delta, m.kind, current_date - m.ago, m.price::numeric, m.currency FROM (VALUES
        (2, 'purchase', 100, '20.00', 'EUR'), (1, 'pack', 100, NULL, NULL), (1, 'gift', 160, NULL, NULL)) m (delta, kind, ago, price, currency)`.execute(db);
    // registered first, but in the same day the copies that came in go first
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) VALUES (${holding}, -1, 'trade', current_date - 98)`.execute(db);
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency) VALUES (${holding}, 1, 'purchase', current_date - 98, 10, 'USD')`.execute(db);
    const read = async (currency: "EUR" | "USD") => (await sql<{ steps: Step[] }>`SELECT ${steps({ ...who, currency }, sql`h.holding_id`)} AS steps FROM portfolio.holding h WHERE h.holding_id = ${holding}`.execute(db)).rows[0]!.steps;
    const { rows: [rate] } = await sql<{ usd: string; eur: string }>`SELECT market.convert(20, 'EUR', 'USD', current_date - 100) AS usd, market.convert(10, 'USD', 'EUR', current_date - 98) AS eur`.execute(db);
    expect(await read("EUR")).toEqual([[1, null], [2, 20], [1, null], [1, Number(rate!.eur)], [-1, null]]);
    expect(await read("USD")).toEqual([[1, null], [2, Number(rate!.usd)], [1, null], [1, 10], [-1, null]]);
    expect(averagePaid(await read("EUR"))).toBe(((40 + Number(rate!.eur)) / 3).toFixed(2));
  } finally { await forget(who); }
});
