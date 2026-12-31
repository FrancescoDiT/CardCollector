// A kind of copy with a random history, some copies in a collection. On every day as many copies can leave as `copies.available` says, and one more is refused.
import * as copies from "@/server/copies/copies.ts";
import { make, put } from "./collections.help.ts";
import { ago, takeBack } from "./copies.help.ts";
import { version } from "./cards.ts";
import { call, done, forget, newPerson, own } from "./help.ts";

const DAYS = 24;

export async function randomDays(seed: number): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const who = await newPerson();
  const { variantId } = await version("LOB-005", "first");
  const story: string[] = [];
  let [holdingId, owned] = ["", 0];
  for (let day = DAYS - 2; day >= 0; day--) {
    const change = owned > 0 && below(3) === 0 ? -1 - below(owned) : below(3);
    if (change === 0) continue;
    holdingId = await own(who, variantId, change, { daysAgo: day, kind: change > 0 ? "pack" : "sale" });
    owned += change;
    story.push(`${change} ${day} days ago`);
  }
  const inside = below(owned);
  if (inside > 0) await put(who, await make(who, "Some"), [holdingId, inside]);

  const problems: string[] = [];
  const remove = (quantity: number, day: string) => copies.remove(who, call({ holdingId, quantity, kind: "loss", day }));
  for (let back = DAYS; back >= 0; back--) {
    const day = ago(back);
    const { free, available } = done(await copies.available(who, { holdingId, day })).data;
    if (free !== owned - inside) problems.push(`${free} free copies, and they are ${owned - inside}`);
    if ((await remove(available + 1, day)).ok) problems.push(`${available + 1} copies left on ${day}`);
    if (available === 0) continue;
    const gone = await remove(available, day);
    if (gone.ok) done(await takeBack(who, gone.changeId));
    else problems.push(`${available} copies could not leave on ${day}: ${gone.error.code}`);
  }
  await forget(who);
  return problems.length === 0 ? [] : [...problems, `${inside} in a collection`, ...story];
}
