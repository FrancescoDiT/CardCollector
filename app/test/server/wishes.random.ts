// Random changes of the wishlist, of the versions left out of the duplicates and of the reminders, then all of them taken back in another order. At the end everything has to be
// as at the start. Answers with what is wrong.
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import * as sets from "@/server/sets/sets.ts";
import * as trades from "@/server/trades/trades.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { call, newPerson } from "./help.ts";

const stateOf = async ({ userId }: Viewer) =>
  (await sql<{ state: string }>`
    SELECT jsonb_build_object('wishes', (SELECT jsonb_agg(to_jsonb(w) ORDER BY w.wishlist_item_id) FROM portfolio.wishlist_item w WHERE w.user_id = ${userId}),
                              'out', (SELECT jsonb_agg(x.variant_id ORDER BY x.variant_id) FROM portfolio.trade_exclusion x WHERE x.user_id = ${userId}),
                              'reminders', (SELECT jsonb_agg(r.set_id ORDER BY r.set_id) FROM portfolio.set_reminder r WHERE r.user_id = ${userId}))::text AS state`.execute(db)).rows[0]!.state;

export async function randomWishes(seed: number): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;

  const who = await newPerson();
  const { rows: cards } = await sql<{ printingId: string; variantId: string }>`
    SELECT printing_id::text AS "printingId", min(variant_id)::text AS "variantId" FROM catalog.printing_variant GROUP BY printing_id ORDER BY printing_id LIMIT 6`.execute(db);
  const { rows: coming } = await sql<{ setId: string }>`SELECT set_id::text AS "setId" FROM catalog.card_set WHERE released_on > current_date ORDER BY set_id LIMIT 3`.execute(db);
  // Some are already there, and no change remembers how they came.
  for (const card of cards.slice(0, 2)) await wishes.add(who, call({ ...card, copies: 2, limit: { amount: "5.00", currency: "EUR" } }));
  await trades.leaveOut(who, call({ variantId: cards[0]!.variantId }));
  await sets.remind(who, call({ ...coming[0]!, on: true }));
  await sql`DELETE FROM portfolio.change WHERE user_id = ${who.userId}`.execute(db);
  const start = await stateOf(who);

  let left: string[] = [];
  const problems: string[] = [];
  const ids = async () => (await sql<{ id: string }>`SELECT wishlist_item_id::text AS id FROM portfolio.wishlist_item WHERE user_id = ${who.userId} ORDER BY 1`.execute(db)).rows.map(({ id }) => id);
  const keep = (what: string, answer: { ok: true; changeId: string | null } | { ok: false; error: { code: string } }) => {
    if (!answer.ok) problems.push(`${what}: ${answer.error.code}`);
    else if (answer.changeId) left.push(answer.changeId);
  };
  /** Takes back one of the changes. One that has nothing to take away yet is asked again later. */
  async function takeBack() {
    const changeId = pick(left);
    const answer = await undo(who, call({ changeId }));
    if (answer.ok) left = left.filter((id) => id !== changeId);
    else if (answer.error.code !== "undoRefused" || (answer.error.details as { reason: string }).reason !== "missing") problems.push(`undo: ${answer.error.code}`);
    return answer.ok;
  }

  for (let i = 0; i < 14; i++) {
    const [now, step] = [await ids(), below(12)];
    if (step < 3) keep("add", await wishes.add(who, call({ printingId: pick(cards).printingId, copies: 1 + below(3) })));
    else if (step < 5 && now.length > 0) keep("oneMore", await wishes.oneMore(who, call({ wishId: pick(now) })));
    else if (step < 7 && now.length > 0) keep("remove", await wishes.remove(who, call({ wishIds: now.filter(() => below(3) === 0).concat(pick(now)) })));
    else if (step < 9) keep("trades", await trades[below(2) ? "leaveOut" : "putBack"](who, call({ variantId: pick(cards.slice(0, 2)).variantId })));
    else if (step < 11) keep("remind", await sets.remind(who, call({ ...pick(coming), on: below(2) === 0 })));
    else if (left.length > 0) await takeBack();
  }
  for (let tries = 0; left.length > 0 && tries < 400; tries++) await takeBack();
  if (left.length > 0) problems.push(`${left.length} changes cannot be taken back`);
  if ((await stateOf(who)) !== start) problems.push("not as at the start");
  return problems;
}
