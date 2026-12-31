// The price alerts, and the prices that were reached, for the bell and the overview.
import { beforeAll, expect, test, vi } from "vitest";
import type { z } from "zod";
import type { NoticeKey } from "@/contracts/notices.ts";
import { AlertNotice, WishNotice } from "@/contracts/notices.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import { withLock } from "@/server/operation.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";
import { alertsOf } from "@/server/wishes/alerts.ts";
import { markPricesRead, pricesReached, unreadPrices } from "@/server/wishes/reached.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { twoExpansions } from "./collections.help.ts";
import { call, done, newPerson, refused } from "./help.ts";
import { expectBack, tablesOf } from "./tables.ts";
import { check, euro, setPrice, whileChecking, wish, type Money } from "./wishes.help.ts";

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});

type Direction = "above" | "below";
const dollars = (amount: string): Money => ({ amount, currency: "USD" });
const create = (who: Viewer, variantId: string, direction: Direction, threshold: Money) => wishes.createAlert(who, call({ variantId, direction, threshold }));
const alert = async (who: Viewer, variantId: string, direction: Direction, threshold: Money) => done(await create(who, variantId, direction, threshold)).data.alertId;
const alertsList = async (who: Viewer, input: Parameters<typeof wishes.alerts>[1] = {}) => done(await wishes.alerts(who, input)).data;
const alertOf = async (who: Viewer, alertId: string) => (await alertsList(who)).items.find((one) => one.alertId === alertId)!;
const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
const undoRefused = (reason: string) => refused("undoRefused", { reason, copies: null, collections: [] });
/** An alert that was reached some days ago, on a price of its own that no other alert here reads. */
const reach = async ({ userId }: Viewer, alertId: string, daysAgo: number) =>
  sql`UPDATE portfolio.price_alert SET is_active = false, triggered_on = current_date - ${daysAgo}::int, triggered_price = threshold WHERE price_alert_id = ${alertId} AND user_id = ${userId}`.execute(db);

// ---------- the alerts ----------

test("the price is compared as it is on the screen, in the currency of the alert", async () => {
  const who = await newPerson();
  const { variantId } = await magic(10); // ten euro, eleven dollars
  const seen = async (direction: Direction, threshold: Money) => {
    await sql`DELETE FROM portfolio.price_alert WHERE user_id = ${who.userId}`.execute(db);
    const { past, gap, state, price, threshold: shown } = await alertOf(who, await alert(who, variantId, direction, threshold));
    return { past, gap, state, price, shown: shown.amount };
  };
  expect(await seen("above", dollars("11.00"))).toEqual({ past: true, gap: 0, state: "waiting", price: "10.00", shown: "10.00" });
  expect(await seen("below", dollars("11.00"))).toMatchObject({ past: true, gap: 0 });
  expect(await seen("above", dollars("11.01"))).toMatchObject({ past: false, gap: expect.closeTo(0.01 / 11, 8) as number });
  expect(await seen("below", dollars("10.99"))).toMatchObject({ past: false, gap: expect.closeTo(0.01 / 11, 8) as number });
  // Beyond the threshold it is a part of the threshold, before it a part of the price of today.
  expect(await seen("above", euro(8))).toMatchObject({ past: true, gap: 0.25 });
  expect(await seen("above", euro(12))).toMatchObject({ past: false, gap: 0.2 });
  expect(await seen("below", euro(5))).toMatchObject({ past: false, gap: 0.5 });
  expect(await seen("below", euro(40))).toMatchObject({ past: true, gap: 0.75 });
});

test("the order: reached from the newest, then the closest, then without a price, then off, on more pages", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const on = async (n: number, direction: Direction, amount: number) => alert(who, (await magic(n)).variantId, direction, euro(amount));
  const [far, near, past, off, unpriced, older, newer] = [
    await on(1, "above", 9), await on(2, "above", 2.1), await on(3, "above", 1), await on(4, "above", 5), await on(26, "above", 5), await on(6, "above", 5), await on(7, "above", 5)];
  done(await wishes.changeAlert(who, call({ alertId: off, active: false })));
  await setPrice((await magic(26)).variantId, null);
  await reach(who, older, 5);
  await reach(who, newer, 1);
  await alert(other, (await magic(1)).variantId, "above", euro(5));
  await alert(who, (await pokemon(3)).variantId, "above", euro(60));
  const { items, total } = await alertsList(who, { game: "magic" });
  expect(items.map(({ alertId, state }) => [alertId, state])).toEqual([
    [newer, "reached"], [older, "reached"], [past, "waiting"], [near, "waiting"], [far, "waiting"], [unpriced, "noPrice"], [off, "off"]]);
  expect(total).toBe(7);
  expect(items[0]).toMatchObject({ reached: { on: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) as string, price: euro(5) }, version: { finish: "normal" }, direction: "above" });
  expect(items[5]).toMatchObject({ price: null, past: false, gap: null, reached: null });
  expect(done(await wishes.counts(who, { game: "magic" })).data.alerts).toEqual({ here: 7, everywhere: 8 });

  const { userId } = await newPerson();
  await sql`INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) SELECT ${userId}, variant_id, 'above', 5000, 'EUR' FROM catalog.printing_variant ORDER BY variant_id LIMIT 61`.execute(db);
  const many = { ...other, userId };
  const pages = [await alertsList(many), await alertsList(many, { page: 2 }), await alertsList(many, { page: 3 })];
  expect(pages.map(({ items: rows, pages: all, total: count }) => [rows.length, all, count])).toEqual([[60, 2, 61], [1, 2, 61], [0, 2, 61]]);
});

test("the window of an alert has every version with its price and the alert of who asks", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const [normal, foil] = [await magic(12), await magic(12, "foil")];
  const alertId = await alert(who, foil.variantId, "below", euro(100));
  await alert(other, normal.variantId, "above", euro(20));
  const { printing, versions } = done(await wishes.alertForm(who, { printingId: normal.printingId })).data;
  expect(printing.printingId).toBe(normal.printingId);
  expect(versions).toMatchObject([
    { variantId: normal.variantId, price: "12.00", alert: null },
    { variantId: foil.variantId, price: "112.00", alert: { alertId, direction: "below", threshold: { typed: euro(100), amount: "100.00" }, state: "waiting" } }]);
  expect(await wishes.alertForm(who, { printingId: "999999999" })).toEqual(refused("notFound"));

  const versionsOfCard = sql`SELECT variant_id FROM catalog.printing_variant WHERE printing_id = ${normal.printingId}`;
  expect(await alertsOf(db, self(who), versionsOfCard)).toEqual([{ alertId, variantId: foil.variantId, direction: "below", state: "waiting" }]);
  expect(await alertsOf(db, self(other), versionsOfCard)).toMatchObject([{ variantId: normal.variantId, direction: "above" }]);
});

test("the same alert from two windows is one, and another amount opens the one that is there", async () => {
  const who = await newPerson();
  const { variantId } = await magic(8);
  const answers = await Promise.all([create(who, variantId, "above", euro(9)), create(who, variantId, "above", euro(9))]);
  const { alertId } = done(answers[0]).data;
  expect(done(answers[1]).data.alertId).toBe(alertId);
  expect((await alertsList(who)).total).toBe(1);
  const exists = refused("alertExists", { alertId });
  expect(await create(who, variantId, "above", euro(10))).toEqual(exists);
  expect(await create(who, variantId, "above", dollars("9.00"))).toEqual(exists);
  expect(await create(who, variantId, "below", euro(9))).toEqual(exists);
  done(await wishes.changeAlert(who, call({ alertId, active: false })));
  expect(await create(who, variantId, "above", euro(9))).toEqual(exists); // it does not wait any more

  const unpriced = await magic(25);
  await setPrice(unpriced.variantId, null);
  expect(await create(who, unpriced.variantId, "above", euro(9))).toEqual(refused("noPrice"));
  expect(await create(who, "999999999", "above", euro(9))).toEqual(refused("notFound"));
  expect(await wishes.changeAlert(await newPerson(), call({ alertId, active: true }))).toEqual(refused("notFound"));
  expect(await create(who, variantId, "above", euro(0))).toMatchObject({ ok: false, error: { code: "invalidInput" } });
});

test("a change, from an alert that is on, off and reached", async () => {
  const who = await newPerson();
  const { variantId } = await magic(9);
  const after = async (from: "on" | "off" | "reached", input: object) => {
    await sql`DELETE FROM portfolio.price_alert WHERE user_id = ${who.userId}`.execute(db);
    const alertId = await alert(who, variantId, "above", euro(20));
    if (from === "off") done(await wishes.changeAlert(who, call({ alertId, active: false })));
    if (from === "reached") await reach(who, alertId, 1);
    done(await wishes.changeAlert(who, call({ alertId, ...input } as never)));
    return (await alertOf(who, alertId)).state;
  };
  const same = { direction: "above", threshold: euro(20) };
  const cases: ["on" | "off" | "reached", object, string][] = [
    ["on", same, "waiting"], ["on", { threshold: euro(21) }, "waiting"], ["on", { active: false }, "off"], ["on", { threshold: euro(21), active: false }, "off"],
    ["off", same, "off"], ["off", { direction: "below" }, "waiting"], ["off", { active: true }, "waiting"],
    ["reached", same, "reached"], ["reached", { threshold: dollars("20.00") }, "waiting"], ["reached", { active: true }, "waiting"], ["reached", { active: false }, "reached"]];
  for (const [from, input, state] of cases) expect(await after(from, input), `${from} ${JSON.stringify(input)}`).toBe(state);
});

test("the nightly check and a change at the same moment: only another amount leaves the alert on", async () => {
  const who = await newPerson();
  const { variantId } = await magic(9);
  const during = async (input: object) => {
    await sql`DELETE FROM portfolio.price_alert WHERE user_id = ${who.userId}`.execute(db);
    const alertId = await alert(who, variantId, "above", euro(8));
    done(await whileChecking(() => wishes.changeAlert(who, call({ alertId, ...input } as never))));
    const { rows: [row] } = await sql`SELECT is_active AS on, triggered_price AS price FROM portfolio.price_alert WHERE price_alert_id = ${alertId}`.execute(db);
    return row;
  };
  expect(await during({ threshold: euro(8) })).toEqual({ on: false, price: "9.00" });
  expect(await during({ active: false })).toEqual({ on: false, price: "9.00" });
  expect(await during({ threshold: euro(10) })).toEqual({ on: true, price: null });
});

test("the undo of a removal gives back the alert on, off or reached, unless the version has another one", async () => {
  const who = await newPerson();
  const { variantId } = await magic(13);
  const alertId = await alert(who, variantId, "above", euro(20));
  const remove = async () => done(await wishes.removeAlert(who, call({ alertId }))).changeId;
  for (const prepare of [async () => {}, () => wishes.changeAlert(who, call({ alertId, active: false })), () => reach(who, alertId, 2)]) {
    await prepare();
    const before = await tablesOf(who);
    const changeId = await remove();
    expect((await alertsList(who)).total).toBe(0);
    done(await takeBack(who, changeId));
    expectBack(await tablesOf(who), before);
  }
  const changeId = await remove();
  expect(await wishes.removeAlert(who, call({ alertId }))).toEqual(refused("notFound"));
  await alert(who, variantId, "below", euro(3)); // in the other direction, which the rule of the database accepts
  expect(await takeBack(who, changeId)).toEqual(undoRefused("taken"));

  await addCards({ game: "magic", code: "GO", name: "Goes", slug: "goes", released: "2020-01-01", cards: [{ number: "1", name: "Goes away", versions: { normal: 1 } }] });
  const gone = (await version("GO 1")).variantId;
  const removal = done(await wishes.removeAlert(who, call({ alertId: await alert(who, gone, "above", euro(2)) }))).changeId;
  await asOwner((owner) => owner.query("DELETE FROM catalog.printing_variant WHERE variant_id = $1", [gone]));
  expect(await takeBack(who, removal)).toEqual(undoRefused("missing"));
});

// ---------- the prices that were reached ----------

type Key = z.output<typeof NoticeKey>;
const reached = async (who: Viewer, game: "magic" | "pokemon" | null = null) => {
  const lines = await pricesReached(self(who), who, game);
  for (const line of lines.alerts) AlertNotice.parse(line);
  for (const line of lines.wishes) WishNotice.parse(line);
  expect(await unreadPrices(self(who), who, game)).toBe(lines.unread);
  return lines;
};
const mark = (who: Viewer, lines: { key: unknown }[]) => withLock("test", who, (trx) => markPricesRead(trx, who.userId, lines.map(({ key }) => key as Key)));

test("the wishes for one card that were reached on the same day are one line, with the lowest price", async () => {
  const who = await newPerson();
  const [normal, foil] = [await magic(14), await magic(14, "foil")];
  await setPrice(foil.variantId, 13);
  await wish(who, { printingId: normal.printingId, variantId: foil.variantId, limit: euro(20) });
  await check(1);
  await wish(who, { printingId: normal.printingId, variantId: normal.variantId, limit: dollars("22.00") });
  await wish(who, { printingId: normal.printingId, variantId: foil.variantId, limit: euro(15) });
  await wish(who, { printingId: (await magic(15)).printingId, limit: euro(1) });
  await check();
  const { wishes: lines, unread } = await reached(who);
  expect(lines).toMatchObject([
    { key: { kind: "wish", printingId: normal.printingId, day: who.today }, wishes: 2, variantId: foil.variantId, version: null, price: euro(13), limit: euro(15), unread: true },
    { wishes: 1, variantId: foil.variantId, version: { finish: "foil" }, price: euro(13), limit: euro(20), unread: true }]);
  expect(unread).toBe(2);
  // The line of yesterday does not hide the one of today.
  await mark(who, [lines[1]!]);
  expect((await reached(who)).wishes.map((line) => line.unread)).toEqual([true, false]);
});

test("the version is named only when there is something to tell apart, and any version opens the cheapest of today", async () => {
  const who = await newPerson();
  const [normal, foil, only] = [await magic(16), await magic(16, "foil"), await pokemon(4)];
  await wish(who, { printingId: normal.printingId, copies: 2, limit: euro(16) });
  await wish(who, { printingId: only.printingId, variantId: only.variantId, limit: euro(54) });
  const alerts = [await alert(who, normal.variantId, "below", euro(17)), await alert(who, only.variantId, "above", euro(1))];
  await check();
  await setPrice(foil.variantId, 2);
  const lines = await reached(who);
  expect(lines.wishes).toMatchObject([
    { key: { printingId: only.printingId }, version: null, variantId: only.variantId }, { key: { printingId: normal.printingId }, version: null, variantId: foil.variantId, wishes: 2, price: euro(16) }]);
  expect(lines.alerts).toMatchObject([
    { key: { alertId: alerts[1] }, version: null, direction: "above", price: euro(54), limit: euro(1) },
    { key: { alertId: alerts[0] }, version: { finish: "normal" }, direction: "below", price: euro(16), limit: euro(17) }]);
  expect(await reached(who, "pokemon")).toMatchObject({ alerts: [{ key: { alertId: alerts[1] } }], wishes: [{ key: { printingId: only.printingId } }], unread: 2 });
});

test("a line that was read stays for 30 days, an unread one until it is read, and none with the notices off", async () => {
  const who = await newPerson();
  const ids: string[] = [];
  for (const [n, daysAgo] of [[17, 30], [18, 31], [19, 31]] as const) {
    ids.push(await alert(who, (await magic(n)).variantId, "above", euro(1)));
    await reach(who, ids.at(-1)!, daysAgo);
  }
  const { ids: [wished] } = await wish(who, { printingId: (await magic(17)).printingId, limit: euro(1) });
  await sql`UPDATE portfolio.wishlist_item SET triggered_on = current_date - 31, triggered_price = 1 WHERE wishlist_item_id = ${wished!}`.execute(db);
  const lines = await reached(who);
  expect(lines.alerts.map(({ key }) => (key as { alertId: string }).alertId)).toEqual([ids[0], ids[2], ids[1]]);
  expect(lines).toMatchObject({ unread: 4, wishes: [{ wishes: 1 }] });
  await mark(who, [...lines.alerts.filter(({ key }) => (key as { alertId: string }).alertId !== ids[2]), ...lines.wishes]);
  const left = await reached(who);
  expect(left.alerts.map(({ key, unread }) => [(key as { alertId: string }).alertId, unread])).toEqual([[ids[0], false], [ids[2], true]]);
  expect(left).toMatchObject({ unread: 1, wishes: [] });

  const quiet = { ...who, settings: { ...who.settings, "notice.prices": false } };
  const query = vi.spyOn(db, "getExecutor");
  expect(await pricesReached(self(quiet), quiet, null)).toEqual({ alerts: [], wishes: [], unread: 0 });
  expect(await unreadPrices(self(quiet), quiet, null)).toBe(0);
  expect(query).not.toHaveBeenCalled();
  await unreadPrices(self(who), who, null);
  expect(query).toHaveBeenCalled();
  query.mockRestore();
});

test("with 100 lines the unread ones come first, so marking all as read twice leaves none", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  await addCards({
    game: "pokemon", code: "HU", name: "Hundred", slug: "hundred", released: "2020-01-01",
    cards: Array.from({ length: 100 }, (_, i) => ({ number: String(i + 1), name: `Card ${i + 1}`, versions: { normal: 1 } })) });
  for (const { userId } of [who, other]) {
    await sql`
      INSERT INTO portfolio.wishlist_item (user_id, printing_id, max_price, currency, triggered_on, triggered_price)
      SELECT ${userId}, printing_id, 2, 'EUR', current_date, 1 FROM catalog.printing JOIN catalog.card_set USING (set_id) WHERE slug = 'hundred' ORDER BY printing_id`.execute(db);
    await sql`
      INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency, is_active, triggered_on, triggered_price)
      SELECT ${userId}, variant_id, 'below', 2, 'EUR', false, current_date, 1 FROM catalog.printing_variant JOIN catalog.printing USING (printing_id) JOIN catalog.card_set USING (set_id) WHERE slug = 'hundred'`.execute(db);
  }
  const first = await reached(who);
  expect([first.alerts.length, first.wishes.length, first.unread]).toEqual([60, 60, 200]);
  await mark(other, first.alerts); // the alerts of somebody else
  expect((await reached(who)).unread).toBe(200);
  await mark(who, [...first.alerts, ...first.wishes]);
  const second = await reached(who);
  expect([second.alerts.length, second.wishes.length, second.unread]).toEqual([60, 60, 80]);
  expect([second.alerts, second.wishes].map((lines) => lines.filter(({ unread }) => unread).length)).toEqual([40, 40]);
  await mark(who, [...second.alerts, ...second.wishes]);
  expect((await reached(who)).unread).toBe(0);
  // The same cards were reached on the same day for somebody else, who has read nothing.
  expect((await reached(other)).unread).toBe(200);
});
