// On the large database: 163,000 cards, and mario who owns 10,000 kinds of copies.
import { expect, test } from "vitest";
import { nothingPaid, paidAfter, steps, type Step } from "@/server/copies/paid.ts";
import { db, sql } from "@/server/db.ts";
import { mario } from "./help.ts";
import { daysBefore, forNothing, snapshotOn, today, valueOn } from "./value.help.ts";

test("the value of 10,000 cards is the one that the daily program saves", () =>
  forNothing(async (trx) => {
    const saved = await snapshotOn(trx, mario, today);
    expect(saved).toHaveLength(3);
    expect(await valueOn(trx, mario, today, true)).toEqual(saved);
    expect(await valueOn(trx, mario, today)).toEqual(saved);
    expect(await valueOn(trx, mario, daysBefore(200))).toEqual(await snapshotOn(trx, mario, daysBefore(200)));
  }));

test("what was paid: nothing is lost for a person with many movements", async () => {
  const { rows } = await sql<{ steps: Step[]; quantity: number }>`
    SELECT h.quantity, ${steps(mario, sql`h.holding_id`)} AS steps FROM portfolio.holding h WHERE h.user_id = ${mario.userId} AND h.quantity > 0`.execute(db);
  expect(rows.length).toBeGreaterThan(1000);
  for (const { steps: movements, quantity } of rows) {
    const { copies, cost, unknown } = movements.reduce(paidAfter, nothingPaid);
    expect(copies + unknown).toBe(quantity);
    if (movements.every(([delta]) => delta > 0)) expect(cost).toBeCloseTo(movements.reduce((sum, [delta, paid]) => sum + delta * (paid ?? 0), 0), 6);
  }
});
