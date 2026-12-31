// Wishes and alerts made with the real operations, for the tests of the wishlist, of the alerts and of the reached prices.
import type { z } from "zod";
import type * as contracts from "@/contracts/wishes.ts";
import type { Viewer } from "@/server/session.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { asOwner } from "./cards.ts";
import { call, done } from "./help.ts";

type Add = z.input<typeof contracts.add.input>;
export type Money = { amount: string; currency: "EUR" | "USD" };
export const euro = (amount: number): Money => ({ amount: amount.toFixed(2), currency: "EUR" });

/** Adds a card and answers with the ids of the wishes, and with the change. */
export async function wish(who: Viewer, input: Add) {
  const { data, changeId } = done(await wishes.add(who, call(input)));
  return { ids: data.wishIds, changeId: changeId! };
}
export const listed = async (who: Viewer, input: Parameters<typeof wishes.list>[1] = {}) => done(await wishes.list(who, input)).data;
export const oneOf = async (who: Viewer, wishId: string) => done(await wishes.one(who, { wishId })).data.wish;

/** The price of today of a version, as the nightly import writes it. */
export const setPrice = (variantId: string, euros: number | null) =>
  asOwner((owner) => euros === null
    ? owner.query("DELETE FROM market.price_current WHERE variant_id = $1", [variantId])
    : owner.query("UPDATE market.price_current SET reference_price = $2 WHERE variant_id = $1", [variantId, euros]));

/** The nightly check, some days ago: it reaches what the prices of today reach. */
export const check = (daysAgo = 0) =>
  asOwner(async (owner) => {
    await owner.query("BEGIN");
    await owner.query("UPDATE market.price_current SET captured_on = current_date - $1::int WHERE captured_on = current_date", [daysAgo]);
    await owner.query("SELECT portfolio.fire_price_alerts(current_date - $1::int)", [daysAgo]);
    await owner.query("UPDATE market.price_current SET captured_on = current_date WHERE captured_on = current_date - $1::int", [daysAgo]);
    await owner.query("COMMIT");
  });

/** Something that a person does while the nightly check has written its rows and has not finished yet. */
export const whileChecking = <Answer>(work: () => Promise<Answer>) =>
  asOwner(async (owner) => {
    await owner.query("BEGIN");
    await owner.query("SELECT portfolio.fire_price_alerts(current_date)");
    const change = work();
    const waiting = "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'";
    for (let i = 0; i < 100 && (await owner.query(waiting)).rows.length === 0; i++) await new Promise((next) => setTimeout(next, 20));
    const { rows } = await owner.query(waiting);
    await owner.query("COMMIT");
    if (rows.length === 0) throw new Error("the change did not wait for the check");
    return change;
  });
