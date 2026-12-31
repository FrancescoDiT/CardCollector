// The first page (WU-51, step 3): what a new account sees, the first day, a month, a year, and the short lists against the pages where they are whole.
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import * as cards from "@/server/cards/cards.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import * as notices from "@/server/notices/notices.ts";
import * as overview from "@/server/overview/overview.ts";
import type { Viewer } from "@/server/session.ts";
import * as sets from "@/server/sets/sets.ts";
import * as wishlist from "@/server/wishes/wishes.ts";
import { ask, prices, saveEvenings } from "./analytics.help.ts";
import { asOwner, version } from "./cards.ts";
import { make, put, twoExpansions } from "./collections.help.ts";
import { ago } from "./copies.help.ts";
import { anna, call, done, mario, newPerson, own } from "./help.ts";
import { check, euro, wish } from "./wishes.help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
let who: Viewer;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});
beforeEach(async () => void (who = await newPerson()));

const GAMES = [null, "yugioh", "pokemon", "magic"] as const;
const value = async (days: 7 | 30 | 90 | 365 = 30, game: (typeof GAMES)[number] = null) => done(await overview.value(who, { days, game })).data;
const zero = { value: "0.00", priced: 0, unpriced: 0 };

test("a new account", async () => {
  expect(done(await overview.binder(who, {})).data).toEqual({ copies: 0, cards: 0, copiesOfOtherGames: 0 });
  expect(await value()).toEqual({
    value: zero, copies: 0, cards: 0, free: 0, inCollections: 0, added: 0, base: ago(0), clipped: true, growth: null, points: [{ day: ago(0), value: "0.00" }], pricesDay: ago(0), waitingFrom: null,
  });
  expect(done(await overview.games(who, {})).data.games).toEqual(["yugioh", "pokemon", "magic"].map((game) => ({ game, copies: 0, value: zero, line: [], top: null })));
  expect(done(await overview.topCards(who, {})).data.items).toEqual([]);
  expect(done(await overview.lookAt(who, {})).data).toEqual({ alerts: [], wishes: [] });
  expect(done(await overview.lastAdded(who, {})).data.items).toEqual([]);
  expect(done(await overview.collections(who, {})).data).toEqual({ items: [], others: 0 });
  expect(done(await overview.completion(who, { game: "magic" })).data).toEqual({ items: [], sets: 0 });
  expect(done(await overview.rarities(who, { game: "magic" })).data.items).toEqual([]);
  expect(done(await overview.releases(who, {})).data.out).toHaveLength(4);
});

test("the first day counts the copies of that day, and the ones of the other games are said apart", async () => {
  await own(who, (await magic(5)).variantId, 3);
  const inside = await own(who, (await magic(6)).variantId, 2);
  await put(who, await make(who, "Deck"), [inside, 1]);
  expect(await value()).toMatchObject({ value: { value: "27.00", priced: 5, unpriced: 0 }, copies: 5, cards: 2, free: 4, inCollections: 1, added: 5, base: ago(0), clipped: true, growth: null, points: [{ day: ago(0), value: "27.00" }] });
  expect(await value(30, "pokemon")).toMatchObject({ copies: 0, added: 0, points: [{ value: "0.00" }] });
  expect(done(await overview.binder(who, { game: "pokemon" })).data).toEqual({ copies: 0, cards: 0, copiesOfOtherGames: 5 });
  expect(done(await overview.binder(who, { game: "magic" })).data).toEqual({ copies: 5, cards: 2, copiesOfOtherGames: 0 });
});

test("a month and a year, with the evening before the period, and a history that is shorter", async () => {
  const card = await magic(7);
  await prices(card, { 420: 2, 365: 2, 310: 2, 255: 2, 200: 2, 145: 2, 90: 3, 40: 4, 0: 6 });
  await own(who, card.variantId, 2, { daysAgo: 400 });
  await own(who, card.variantId, 1, { daysAgo: 30 });
  await own(who, card.variantId, 1, { daysAgo: 29 });
  await saveEvenings(who);
  const [month, year] = [await value(30), await value(365)];
  expect(month).toMatchObject({ base: ago(30), clipped: false, added: 1, growth: 1, copies: 4 });
  expect([month.points.length, month.points[0], month.points.at(-1)]).toEqual([31, { day: ago(30), value: "12.00" }, { day: ago(0), value: "24.00" }]);
  expect([year.points.length, year.added, year.points[0]]).toEqual([366, 2, { day: ago(365), value: "4.00" }]);
  expect(year).toMatchObject({ clipped: false, growth: 5 });
  const { line } = done(await overview.games(who, {})).data.games[2]!;
  expect([line.length, line[0], line.at(-1)]).toEqual([91, "6.00", "24.00"]);

  who = await newPerson();
  await own(who, card.variantId, 1, { daysAgo: 10 });
  await saveEvenings(who);
  expect(await value()).toMatchObject({ base: ago(10), clipped: true, added: 0 });
  // The same numbers as the analytics of the same days
  const headline = await ask(who).headline();
  expect(headline).toMatchObject({ period: { base: ago(10) }, added: 0 });
});

test("a binder with only Yu-Gi-Oh! cards, without prices: no value, and the most precious are the rarest", async () => {
  for (const table of ["price_current", "price_history"]) await asOwner((owner) => owner.query(
    `DELETE FROM market.${table} WHERE variant_id IN (SELECT variant_id FROM catalog.printing_variant JOIN catalog.printing USING (printing_id) JOIN catalog.game USING (game_id) WHERE code = 'yugioh')`));
  for (const [code, words, rarity] of [["MRD-005", "first"], ["RA05-EN057", null, "Quarter Century Secret Rare"], ["LOB-005", "first"]] as const)
    await own(who, (await version(code, words, rarity ? { rarity } : undefined)).variantId, 1, { daysAgo: 3 });
  await saveEvenings(who);
  const { value: total, points, growth } = await value();
  expect([total, new Set(points.map((point) => point.value)), growth]).toEqual([{ value: "0.00", priced: 0, unpriced: 3 }, new Set([null]), null]);
  const { games } = done(await overview.games(who, {})).data;
  expect(games.map(({ game, copies, line, top }) => [game, copies, line, top?.printing.code])).toEqual([["yugioh", 3, [], "RA05-IT057"], ["pokemon", 0, [], undefined], ["magic", 0, [], undefined]]);
  const { items } = done(await overview.topCards(who, {})).data;
  expect(items.map(({ printing, price }) => [printing.code, price])).toEqual([["RA05-IT057", null], ["LDD-I005", null], ["MRD-005", null]]);
});

test("the price of one copy decides, not how many there are", async () => {
  await own(who, (await magic(5)).variantId, 20);
  await own(who, (await pokemon(12)).variantId, 1);
  const { items } = done(await overview.topCards(who, {})).data;
  expect(items.map(({ printing, price }) => [printing.code, price])).toEqual([["PP 12", "62.00"], ["MM 5", "5.00"]]);
  for (let n = 10; n < 20; n++) await own(who, (await magic(n)).variantId, 1);
  expect(done(await overview.topCards(who, {})).data.items).toHaveLength(9);
  expect(done(await overview.topCards(who, { game: "pokemon" })).data.items).toHaveLength(1);
});

test("the last cards registered: by the moment and not by the date, one for each card, only what is still there", async () => {
  const [one, two, foil] = [await magic(1), await magic(2), await magic(1, "foil")];
  await own(who, one.variantId, 1);
  await own(who, two.variantId, 1, { daysAgo: 300 });
  await own(who, foil.variantId, 2, { daysAgo: 100 });
  const gone = await own(who, (await magic(3)).variantId, 1);
  done(await copies.remove(who, call({ holdingId: gone, quantity: 1, kind: "loss", day: ago(0) })));
  const listed = async (game: (typeof GAMES)[number] = null) => done(await overview.lastAdded(who, { game })).data.items.map(({ version, copies }) => [version.variantId, copies]);
  expect(await listed()).toEqual([[foil.variantId, 2], [two.variantId, 1]]);
  expect(await listed("pokemon")).toEqual([]);
  for (let n = 4; n <= 16; n++) await own(who, (await magic(n)).variantId, 1);
  const twelve = await listed();
  expect([twelve.length, twelve[0]]).toEqual([12, [(await magic(16)).variantId, 1]]);
});

test("the collections, the releases, the completion and what to look at are the first lines of their pages", async () => {
  for (const person of [mario, anna]) {
    for (const game of GAMES) {
      const [mine, all] = [done(await overview.collections(person, { game })).data, done(await collections.list(person, { game })).data.collections];
      expect(mine.items).toEqual(all.slice(0, 8).map(({ collectionId, name, hue, copies, value }) => ({ collectionId, name, hue, copies, value })));
      expect(mine.others).toBe(Math.max(0, all.length - 8));
      const [look, bell] = [done(await overview.lookAt(person, { game })).data, done(await notices.list(person, { game })).data];
      expect(look.alerts).toEqual(bell.alerts.slice(0, 6));
      expect(look.wishes).toEqual(bell.wishes.slice(0, 6 - look.alerts.length));
      const { out, coming } = done(await overview.releases(person, { game })).data;
      for (const [part, rows] of [["released", out], ["coming", coming]] as const) {
        const { items: whole } = done(await sets.list(person, { game, part })).data;
        expect(rows.length).toBeLessThanOrEqual(4);
        for (const { cards: places, ...brief } of rows) {
          const row = whole.find(({ setId }) => setId === brief.setId);
          if (row) expect({ ...brief, places }).toEqual({ ...Object.fromEntries(Object.keys(brief).map((key) => [key, row[key as keyof typeof row]])), places: row.progress.places || null });
        }
      }
      if (game === null) continue;
      const near = done(await overview.completion(person, { game })).data;
      const started = done(await sets.progress(person, { game })).data.items.filter(({ progress }) => progress.have > 0);
      expect(near).toEqual({ items: started.slice(0, 8).map(({ value: _, ...set }) => set), sets: started.length });
    }
  }
  for (let i = 0; i < 9; i++) await make(who, `Collection ${i}`);
  expect(done(await overview.collections(who, {})).data).toMatchObject({ others: 1, items: { length: 8 } });
});

test("six lines to look at, the alerts first", async () => {
  for (let n = 17; n <= 24; n++) await wish(who, { printingId: (await magic(n)).printingId, limit: euro(900) });
  await check();
  const lines = async () => {
    const { alerts, wishes } = done(await overview.lookAt(who, {})).data;
    return [alerts.length, wishes.length];
  };
  expect(await lines()).toEqual([0, 6]);
  const alert = async (n: number) => done(await wishlist.createAlert(who, call({ variantId: (await magic(n)).variantId, direction: "above", threshold: euro(1) })));
  for (let n = 10; n <= 13; n++) await alert(n);
  await check();
  expect(await lines()).toEqual([4, 2]);
  for (let n = 14; n <= 17; n++) await alert(n);
  await check();
  expect(await lines()).toEqual([6, 0]);
});

test("the seven rarities with most copies, and one group for the cards without any", async () => {
  await own(who, (await version("SR03-ENTKN")).variantId, 4);
  await own(who, (await version("LOB-001", "first")).variantId, 3);
  await own(who, (await version("LOB-005", "first")).variantId, 2);
  await own(who, (await version("MRD-005", "first")).variantId, 1);
  expect(done(await overview.rarities(who, { game: "yugioh" })).data.items).toEqual([{ name: "Ultra Rare", copies: 5 }, { name: null, copies: 4 }, { name: "Common", copies: 1 }]);
  for (const rarity of ["Super Rare", "Secret Rare", "Platinum Secret Rare", "Quarter Century Secret Rare", "Prismatic Collector's Rare", "Prismatic Ultimate Rare"])
    await own(who, (await version("RA05-EN057", null, { rarity })).variantId, 10);
  expect(done(await overview.rarities(who, { game: "yugioh" })).data.items).toHaveLength(7);
});

test("the list, the overview and the analytics say the same copies and the same value, for each game and currency", async () => {
  for (const person of [mario, anna])
    for (const currency of ["EUR", "USD"] as const)
      for (const game of GAMES) {
        const viewer = { ...person, currency };
        const { summary } = done(await cards.list(viewer, { game, filters: {} })).data;
        const now = done(await overview.value(viewer, { game, days: 30 })).data;
        const headline = await ask(viewer).headline({ game });
        expect([now.copies, now.value]).toEqual([summary.copies, summary.value]);
        expect([headline.copies, headline.value, headline.cards]).toEqual([summary.copies, summary.value, now.cards]);
        expect(done(await overview.binder(viewer, { game })).data).toMatchObject({ copies: summary.copies, cards: now.cards });
      }
});
