// Two people, two games and seventy days: files that are missing, broken or late, cards recorded, sold, corrected or deleted with a past date, links that
// change, and programs that are stopped. After every run each day is compared with the separate calculation. Answers with what is wrong.
import { alone } from "@/jobs/context.ts";
import { prices } from "@/jobs/prices/prices.ts";
import { value } from "@/jobs/value/value.ts";
import { db, ruleOf, sql } from "@/server/db.ts";
import { asOwner } from "../../server/cards.ts";
import { forget, own } from "../../server/help.ts";
import { newPerson } from "../prices/people.ts";
import { run } from "../prices/run.ts";
import type { Products } from "../prices/saved.ts";
import { CARDS, file, link, newWorld, wrongDays } from "./model.ts";

const DAYS = 70;

/** Ends the connection of the program that is at work, as after a `kill`: its lock is free, and what it had not closed is taken back. */
export const cutConnection = () =>
  asOwner((owner) => owner.query("SELECT pg_terminate_backend(pid) FROM pg_locks WHERE locktype = 'advisory' AND classid = 8 AND database = (SELECT oid FROM pg_database WHERE datname = current_database())"));

export async function randomDays(seed: number): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;

  const world = await newWorld();
  const people = [await newPerson(), await newPerson()];
  /** Six products for each game, and some of them have no price on that day. */
  const products = (): Products => Object.fromEntries([1, 2, 3, 4, 5, 6].map((id) => [id, [pick(["", 0, below(900) / 100 + 0.05]), pick(["", below(900) / 100 + 0.05])]]));
  /** A day that is missing, or whose file is broken. A good one never changes. */
  async function newFile(ago: number) {
    const game = pick(["magic", "pokemon"] as const);
    if (!world.files[`${game} ${ago}`]) await file(world, game, ago, below(8) === 0 ? null : products());
  }
  for (const card of CARDS) if (below(4) > 0) await link(world, card, 1 + below(6));
  for (let ago = DAYS; ago >= 0; ago--) for (let i = 0; i < 2; i++) if (below(4) > 0) await newFile(ago);

  async function stoppedRun() {
    const work = alone(new AbortController().signal, async (context) => void (await value(context))).catch(() => {});
    await new Promise((later) => setTimeout(later, 20 + below(300)));
    await cutConnection();
    await work;
  }

  for (let step = 0; step < 8; step++) {
    for (let i = 1 + below(4); i > 0; i--) {
      const { rows: [movement] } = await sql<{ id: string; holding: string }>`SELECT movement_id AS id, holding_id AS holding FROM portfolio.movement ORDER BY hashint8(movement_id + ${below(1000)}) LIMIT 1`.execute(db);
      const change = pick(["buy", "buy", "buy", "sell", "delete", "move", "correct", "link", "file"] as const);
      const ago = below(DAYS + 5);
      try {
        if (change === "buy") await own(pick(people), pick(CARDS).variantId, 1 + below(3), { daysAgo: ago });
        if (change === "sell") await own(pick(people), pick(CARDS).variantId, -1, { daysAgo: ago, kind: "sale" });
        if (change === "delete" && movement) await sql`DELETE FROM portfolio.movement WHERE movement_id = ${movement.id}`.execute(db);
        if (change === "move" && movement) await sql`UPDATE portfolio.movement SET occurred_on = current_date - ${ago}::int WHERE movement_id = ${movement.id}`.execute(db);
        if (change === "correct" && movement) await sql`UPDATE portfolio.holding SET variant_id = ${pick(CARDS).variantId} WHERE holding_id = ${movement.holding}`.execute(db);
      } catch (error) {
        if (!ruleOf(error)) throw error; // the database refuses fewer than zero copies, and two rows for one version
      }
      if (change === "link") await link(world, pick(CARDS), below(5) === 0 ? null : 1 + below(6));
      if (change === "file") await newFile(below(DAYS));
    }
    if (below(3) === 0) await stoppedRun();
    await run(prices);
    await run(value);
    for (const { userId } of people) {
      const wrong = await wrongDays(world, userId);
      if (wrong.length > 0) return [`step ${step}`, ...wrong.slice(0, 5)];
    }
  }
  for (const who of people) await forget(who);
  return [];
}
