// The bell: which lines are there, which ones are unread, and what "mark all as read" leaves (WU-49, step 8). The prices that were reached have their tests in alerts.test.ts.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { z } from "zod";
import type { NoticeKey } from "@/contracts/notices.ts";
import type { Settings } from "@/contracts/settings.ts";
import { db, sql } from "@/server/db.ts";
import * as notices from "@/server/notices/notices.ts";
import type { Viewer } from "@/server/session.ts";
import * as sets from "@/server/sets/sets.ts";
import type { Set as Expansion } from "../database/catalogue.ts";
import { addCards, asOwner } from "./cards.ts";
import { twoExpansions } from "./collections.help.ts";
import { anna, call, done, forget, mario, newPerson, refused } from "./help.ts";
import { tablesOf } from "./tables.ts";
import { check, euro, wish } from "./wishes.help.ts";

const GAMES = ["yugioh", "pokemon", "magic"] as const;
type Game = (typeof GAMES)[number];
/** By days from today. Around the two limits, today, and without a day. */
const DAYS = [-60, -31, -30, -1, 0, 1, 14, 15, 90, null];
type News = { id: string; game: Game; days: number | null; promo: boolean };
let news: News[] = [];

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = '2010-01-01' WHERE released_on > current_date - 100")); // only the sets below are news
  const kinds: { game: Game; type?: string }[] = [{ game: "yugioh" }, { game: "pokemon" }, { game: "magic", type: "expansion" }, { game: "magic", type: "promo" }];
  await addCards(...kinds.flatMap(({ game, type }) => DAYS.map((released): Expansion => ({
    game, type, code: `N${released ?? ""}`, slug: `news ${type ?? "set"} ${released}`, name: `${game} ${type ?? "set"} ${released}`, released, cards: [{ number: "1", name: `${game} news`, versions: { normal: 1 } }] }))));
  news = (await sql<News>`
    SELECT set_id::text AS id, g.code AS game, released_on - current_date AS days, set_type IS NOT DISTINCT FROM 'promo' AS promo
      FROM catalog.card_set JOIN catalog.game g USING (game_id) WHERE slug LIKE 'news %' ORDER BY set_id`.execute(db)).rows;
  expect(news).toHaveLength(40);
});

const bell = async (who: Viewer, game: Game | null = null) => done(await notices.list(who, { game })).data;
const unread = async (who: Viewer, game: Game | null = null) => done(await notices.unread(who, { game })).data.unread;
type Bell = Awaited<ReturnType<typeof bell>>;
const LISTS = ["registered", "alerts", "wishes", "released", "coming", "announced", "followed"] as const;
const linesOf = (all: Bell) => LISTS.flatMap((list) => all[list].map(({ key, unread }) => ({ list, key, unread })));
const read = async (who: Viewer, keys: z.input<typeof NoticeKey>[]) => done(await notices.markRead(who, call({ keys })));
const readAll = async (who: Viewer, game: Game | null = null) => read(who, linesOf(await bell(who, game)).map(({ key }) => key));
const withSettings = (who: Viewer, off: (keyof Settings)[]): Viewer => ({ ...who, settings: { ...who.settings, ...Object.fromEntries(off.map((key) => [key, false])) } });
const setNotice = ({ userId }: Viewer, setId: string, kind: string, { daysAgo = 0, read = false } = {}) =>
  sql`INSERT INTO portfolio.set_notification (user_id, set_id, kind, created_at, read_at) VALUES (${userId}, ${setId}, ${kind}, now() - ${daysAgo} * interval '1 day', ${read ? sql`now()` : null})`.execute(db);
const reminder = ({ userId }: Viewer, setId: string) => sql`INSERT INTO portfolio.set_reminder (user_id, set_id) VALUES (${userId}, ${setId})`.execute(db);

// ---------- which lines ----------

const SWITCHES = ["notice.yugioh.announced", "notice.yugioh.released", "notice.pokemon.released", "notice.magic.announced", "notice.magic.released"] as const;
type Saved = { daysAgo: number; read: boolean };
type Case = News & { reminded: boolean; released?: Saved; announced?: Saved };

/** Where a set is, by the rules of the unit written one after the other. */
function expected({ game, days, promo, reminded, released, announced }: Case, off: readonly string[]) {
  const out = days !== null && days <= 0;
  const on = !promo && !off.includes(`notice.${game}.${out || game === "pokemon" ? "released" : "announced"}`);
  const saved = out ? released : announced;
  const fresh = saved !== undefined && !saved.read;
  if (out) return (on || reminded) && (days >= -30 || fresh) ? { list: "released", unread: fresh } : null;
  if (on && days !== null && days <= 14) return { list: "coming", unread: fresh };
  if (on && saved && (fresh || saved.daysAgo < 30)) return { list: "announced", unread: fresh };
  return reminded ? { list: "followed", unread: false } : null;
}

test("every set is in the list of its moment, for every switch, reminder and notice, and the number is the one of the unread lines", async () => {
  let x = 20261225;
  const chance = (n: number) => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n < 1;
  const seen = new Set<string>();
  for (let round = 0; round < 12; round++) {
    const person = await newPerson();
    const off = SWITCHES.filter(() => chance(3));
    const who = withSettings(person, [...off]);
    const cases: Case[] = [];
    for (const one of news) {
      const saved = (): Saved | undefined => (chance(2) ? { daysAgo: chance(2) ? 40 : 3, read: chance(2) } : undefined);
      const each = { ...one, reminded: chance(3), released: saved(), announced: saved() };
      cases.push(each);
      if (each.reminded) await reminder(who, one.id);
      if (each.released) await setNotice(who, one.id, "released", each.released);
      if (each.announced) await setNotice(who, one.id, "announced", each.announced);
    }
    for (const game of [null, ...GAMES]) {
      const wanted = cases.filter((one) => game === null || one.game === game).flatMap((one) => {
        const line = expected(one, off);
        return line ? [`${one.id} ${line.list} ${line.unread}`] : [];
      });
      const all = await bell(who, game);
      const lines = linesOf(all);
      expect(lines.map(({ list, key, unread }) => `${"setId" in key ? key.setId : "?"} ${list} ${unread}`).sort(), `round ${round}, ${game}, off: ${off.join()}`).toEqual(wanted.sort());
      for (const { list, key } of lines) expect(key.kind).toBe(list === "released" ? "released" : "announced");
      expect([all.unread, await unread(who, game)]).toEqual([lines.filter((line) => line.unread).length, all.unread]);
      // The newest of the ones that are out first, the closest of the others first, and at the end the ones without a day.
      for (const list of ["coming", "announced", "followed"] as const) expect(all[list].map(({ set }) => set.releasedOn ?? "9999")).toEqual(all[list].map(({ set }) => set.releasedOn ?? "9999").toSorted());
      expect(all.released.map(({ set }) => set.releasedOn!)).toEqual(all.released.map(({ set }) => set.releasedOn!).toSorted().reverse());
      for (const { list } of lines) seen.add(list);
    }
    for (const game of [...GAMES, null]) {
      await readAll(who, game);
      expect(await unread(who, game)).toBe(0);
    }
    await forget(person);
  }
  expect([...seen].sort()).toEqual(["announced", "coming", "followed", "released"]);
});

test("the next release is there only when none comes in 14 days, and is never a promo", async () => {
  const who = await newPerson();
  expect((await bell(who)).next).toBeNull();
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = released_on + 100 WHERE released_on > current_date AND game_id = (SELECT game_id FROM catalog.game WHERE code = 'magic') AND set_type <> 'promo'"));
  expect((await bell(who, "magic")).next).toMatchObject({ name: { text: "magic expansion 1" } });
  expect((await bell(who, "yugioh")).next).toBeNull();
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = released_on - 100 WHERE released_on > current_date + 100 AND game_id = (SELECT game_id FROM catalog.game WHERE code = 'magic') AND set_type <> 'promo'"));
  expect((await bell(who, "magic")).next).toBeNull();
});

test("a set that nobody gets in the lists is not in the bell either", async () => {
  const who = await newPerson();
  const { rows: [renaissance] } = await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.card_set WHERE slug = 'ren'`.execute(db);
  await setNotice(who, renaissance!.id, "released");
  expect([linesOf(await bell(who)).filter(({ unread }) => unread), await unread(who)]).toEqual([[], 0]);
});

// ---------- more lines than fit ----------

test("with more than 60 sets the unread ones have the place first, and they all go away in two times", async () => {
  await addCards(...Array.from({ length: 70 }, (_, i): Expansion => ({ game: "pokemon", code: `P${i}`, slug: `plenty ${i}`, name: `Plenty ${i}`, released: -1 - (i % 20), cards: [] })));
  const { rows: plenty } = await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.card_set WHERE slug LIKE 'plenty %' ORDER BY released_on DESC, set_id`.execute(db);
  const who = await newPerson();
  // The five oldest are the only unread ones.
  for (const [i, { id }] of plenty.entries()) await setNotice(who, id, "released", { read: i < 65 });
  const [all, count] = [await bell(who, "pokemon"), await unread(who, "pokemon")];
  expect([all.released.length, all.unread, count, all.released.filter((line) => line.unread).length]).toEqual([60, 5, 5, 5]);
  await sql`UPDATE portfolio.set_notification SET read_at = NULL WHERE user_id = ${who.userId}`.execute(db);
  for (const left of [70, 10, 0]) {
    expect([(await bell(who, "pokemon")).unread, await unread(who, "pokemon")]).toEqual([left, left]);
    await readAll(who, "pokemon");
  }
  await asOwner((owner) => owner.query("DELETE FROM catalog.card_set WHERE slug LIKE 'plenty %'"));
});

test("a hundred wishes reached in one day are read in two times", async () => {
  const who = await newPerson();
  const { magic } = await twoExpansions();
  await addCards({ game: "magic", code: "HW", name: "Hundred", slug: "hundred", released: "2020-01-01", cards: Array.from({ length: 70 }, (_, i) => ({ number: String(i + 1), name: `Hundred ${i}`, versions: { normal: 1 } })) });
  const { rows: cards } = await sql<{ id: string }>`SELECT printing_id::text AS id FROM catalog.printing JOIN catalog.card_set USING (set_id) WHERE slug = 'hundred'`.execute(db);
  const ids = [...cards.map(({ id }) => id), ...(await Promise.all(Array.from({ length: 30 }, (_, i) => magic(i + 1)))).map(({ printingId }) => printingId)];
  for (const printingId of ids) await wish(who, { printingId, limit: euro(500) });
  await check();
  for (const left of [100, 40, 0]) {
    const all = await bell(who);
    expect([all.wishes.length, all.unread, await unread(who)]).toEqual([60, left, left]);
    await readAll(who);
  }
});

// ---------- one line at a time ----------

test("one key marks one line of one person, and what is not there is no error", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const [today, tomorrow] = [news.find(({ game, days }) => game === "yugioh" && days === 0)!, news.find(({ game, days }) => game === "yugioh" && days === 1)!];
  for (const person of [who, other]) for (const [{ id }, kind] of [[today, "released"], [today, "announced"], [tomorrow, "announced"]] as const) await setNotice(person, id, kind);
  const hers = await tablesOf(other);
  expect(await unread(who)).toBe(2); // the old notice of a set that is out by now is not a line
  await read(who, [{ kind: "released", setId: today.id }, { kind: "released", setId: tomorrow.id }, { kind: "announced", setId: "999999999" }]);
  expect([await unread(who), linesOf(await bell(who)).filter((line) => line.unread).map(({ key }) => key)]).toEqual([1, [{ kind: "announced", setId: tomorrow.id }]]);
  const moment = async () => (await tablesOf(who)).set_notification;
  const before = await moment();
  await read(who, [{ kind: "released", setId: today.id }]); // it keeps the moment of the first time
  expect(await moment()).toEqual(before);
  expect(await tablesOf(other)).toEqual(hers);
});

test("a promo with a reminder is one unread line on its day, and one without is nowhere", async () => {
  const who = await newPerson();
  const [promo, silent] = [news.find(({ promo, days }) => promo && days === 90)!, news.find(({ promo, days }) => promo && days === 15)!];
  done(await sets.remind(who, call({ setId: promo.id, on: true })));
  const of = async (id: string) => linesOf(await bell(who)).filter(({ key }) => "setId" in key && key.setId === id).map(({ list, unread }) => [list, unread]);
  expect([await of(promo.id), await of(silent.id), await unread(who)]).toEqual([[["followed", false]], [], 0]);
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = current_date WHERE set_id = ANY ($1)", [[promo.id, silent.id]]));
  await setNotice(who, promo.id, "released");
  expect([await of(promo.id), await of(silent.id), await unread(who)]).toEqual([[["released", true]], [], 1]);
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = current_date + CASE WHEN set_id = $1 THEN 90 ELSE 15 END WHERE set_id = ANY ($2)", [promo.id, [promo.id, silent.id]]));
});

// ---------- the new accounts ----------

test("the administrator reads who has made an account, whatever game is chosen, and nobody else does", async () => {
  await sql`UPDATE auth.registration SET seen_until = now()`.execute(db);
  const [start, magic] = [await unread(mario), await unread(mario, "magic")];
  const [first, second] = [await newPerson(), await newPerson()];
  expect([await unread(mario), await unread(mario, "magic")]).toEqual([start + 2, magic + 2]);
  const { registered, unread: count } = await bell(mario, "magic");
  expect(registered.slice(0, 2)).toMatchObject([
    { key: { kind: "registered", userId: second.userId }, unread: true, name: second.userName }, { key: { kind: "registered", userId: first.userId }, unread: true, name: first.userName }]);
  expect(count).toBe(magic + 2);
  expect((await bell(anna)).registered).toEqual([]);

  // The same key in the hands of somebody else marks nothing, also when the program thinks that they are the administrator.
  const key = { kind: "registered", userId: second.userId } as const;
  await read(anna, [key]);
  await read({ ...anna, administrator: true }, [key]);
  expect((await bell({ ...anna, administrator: true })).registered).toEqual([]);
  expect(await unread(mario)).toBe(start + 2);
  await read(mario, [{ kind: "registered", userId: first.userId }]);
  expect(await unread(mario)).toBe(start + 1);
  await read(mario, [key]);
  expect([await unread(mario), (await bell(mario)).registered.slice(0, 2).map((line) => line.unread)]).toEqual([start, [false, false]]);
  await read(mario, [{ kind: "registered", userId: first.userId }]); // an older one does not make the newer one unread again
  expect(await unread(mario)).toBe(start);
});

test("a new account is a line until it is read, and for 30 days. One that was closed is none", async () => {
  const [old, closed] = [await newPerson(), await newPerson()];
  await asOwner(async (owner) => {
    await owner.query("UPDATE auth.registration SET seen_until = now() - interval '60 days'");
    await owner.query("UPDATE portfolio.app_user SET created_at = now() - interval '40 days' WHERE user_id = $1", [old.userId]);
    await owner.query("UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = $1", [closed.userId]);
  });
  const lineOf = async ({ userName }: Viewer) => (await bell(mario)).registered.find(({ name }) => name === userName);
  expect(await lineOf(old)).toMatchObject({ unread: true });
  expect(await lineOf(closed)).toBeUndefined();
  await read(mario, [{ kind: "registered", userId: old.userId }]);
  expect(await lineOf(old)).toBeUndefined();
});

test("with more than 60 new accounts the number counts them all", async () => {
  await sql`UPDATE auth.registration SET seen_until = now()`.execute(db);
  const start = await unread(mario);
  const made = await Promise.all(Array.from({ length: 65 }, newPerson));
  const { registered, unread: count } = await bell(mario);
  expect([registered.length, count, await unread(mario)]).toEqual([60, start + 65, start + 65]);
  await readAll(mario);
  expect(await unread(mario)).toBe(0);
  for (const one of made) await forget(one);
});

test("the list of the keys has a limit", async () => {
  expect(await notices.markRead(mario, call({ keys: [] }))).toMatchObject(refused("invalidInput", { issues: [{ path: "keys" }] }));
});

afterAll(() => sql`UPDATE auth.registration SET seen_until = now()`.execute(db));
