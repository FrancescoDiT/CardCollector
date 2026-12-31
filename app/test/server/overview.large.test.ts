// The overview and the analytics with 10,000 kinds of owned copies and one year of prices: their numbers against the card list, and their times. The limits are in "Speed" of
// 01-architecture.md: 200 ms for each block of the overview, one second for the whole page of the analytics.
import { beforeAll, expect, test, vi } from "vitest";
import { Game } from "@/contracts/values.ts";
import * as analytics from "@/server/analytics/analytics.ts";
import * as cards from "@/server/cards/cards.ts";
import * as overview from "@/server/overview/overview.ts";
import { ask } from "./analytics.help.ts";
import { asOwner } from "./cards.ts";
import { ago } from "./copies.help.ts";
import { done, mario } from "./help.ts";
import { quick } from "./times.ts";

const [BLOCK, PAGE] = [200, 1000];
const GAMES = [null, ...Game.options] as const;
const PERIODS = { month: { days: 30 }, year: { days: 365 }, past: { from: ago(300), to: ago(100) } } as const;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await asOwner((owner) => owner.query("ANALYZE portfolio.holding, portfolio.movement, portfolio.value_daily, market.price_history, market.price_current"));
});

test("the list, the overview and the analytics have the same copies and the same value, for each game, in euro and in dollars", async () => {
  const cents = (amount: string | null) => Math.round(Number(amount ?? 0) * 100);
  for (const currency of ["EUR", "USD"] as const) {
    const who = { ...mario, currency };
    const tiles = done(await overview.games(who, {})).data.games;
    for (const game of GAMES) {
      const { copies, value } = done(await cards.list(who, { game, filters: {} })).data.summary;
      expect(copies).toBeGreaterThan(0);
      const first = done(await overview.value(who, { game, days: 30 })).data;
      const [headline, chart, added, kinds, spent, mix] = await Promise.all([ask(who).headline({ game }), ask(who).value({ game }), ask(who).added({ game }), ask(who).kinds({ game }), ask(who).spent({ game }), ask(who).mix({ game })]);
      const about = `${currency} ${game}`;
      expect({ copies: first.copies, value: first.value }, about).toEqual({ copies, value });
      expect({ copies: headline.copies, value: headline.value, cards: headline.cards }, about).toEqual({ copies, value, cards: first.cards });
      expect(done(await overview.binder(who, { game })).data, about).toMatchObject({ copies, cards: first.cards });
      if (game !== null) expect(tiles.find((tile) => tile.game === game), about).toMatchObject({ copies, value });
      // The two charts are the same line, and end with the value of now
      expect(first.points, about).toEqual(chart.points.map(({ day, total }) => ({ day, value: total })));
      expect(chart.points.at(-1)!.total, about).toBe(value.priced === 0 ? null : value.value);
      // A saved evening is rounded for each game
      expect(Math.abs(cents(chart.points[0]!.total) - cents(headline.start!.value.value)), about).toBeLessThanOrEqual(3);
      expect(cents(headline.change!.fromPrices) + cents(headline.change!.fromCards), about).toBe(cents(value.value) - cents(headline.start!.value.value));
      const sum = (numbers: number[]) => numbers.reduce((all, n) => all + n, 0);
      expect(sum(added.columns.map(({ total }) => total)), about).toBe(headline.added);
      expect([sum(kinds.kinds.map((kind) => kind.added)), sum(kinds.kinds.map(({ removed }) => removed))], about).toEqual([headline.added, headline.removed]);
      expect(headline.start!.copies + headline.added - headline.removed, about).toBe(copies);
      expect(first.added, about).toBe(headline.added);
      expect(spent.all.copies + spent.all.noPrice + spent.all.notRecorded, about).toBe(copies);
      expect(mix.unpriced, about).toBe(value.unpriced);
      for (const { byCopies, byValue } of [mix.set, mix.rarity, mix.lang, mix.condition]) {
        expect(sum(byCopies.groups.map((group) => group.copies)) + (byCopies.rest?.copies ?? 0), about).toBe(copies);
        // Each expansion is rounded by itself: in euro exactly, in dollars up to half a cent for each group
        const groups = byValue.groups.length + (byValue.rest?.groups ?? 0);
        expect(Math.abs(sum(byValue.groups.map((group) => cents(group.value))) + cents(byValue.rest?.value ?? null) - cents(value.value)), about).toBeLessThanOrEqual(currency === "EUR" ? 0 : groups / 2 + 1);
      }
    }
  }
}, 60_000);

test("each block of the overview", async () => {
  for (const game of [null, "magic"] as const) {
    const scope = { game };
    const blocks: [string, () => Promise<unknown>][] = [
      ["binder", async () => done(await overview.binder(mario, scope))], ["value of a month", async () => done(await overview.value(mario, { ...scope, days: 30 }))],
      ["value of a year", async () => done(await overview.value(mario, { ...scope, days: 365 }))], ["games", async () => done(await overview.games(mario, {}))],
      ["topCards", async () => done(await overview.topCards(mario, scope))], ["lookAt", async () => done(await overview.lookAt(mario, scope))], ["lastAdded", async () => done(await overview.lastAdded(mario, scope))],
      ["collections", async () => done(await overview.collections(mario, scope))], ["releases", async () => done(await overview.releases(mario, scope))],
      ...(game === null ? [] : [["completion", async () => done(await overview.completion(mario, { game }))], ["rarities", async () => done(await overview.rarities(mario, { game }))]] as [string, () => Promise<unknown>][]),
    ];
    for (const [name, work] of blocks) await quick(BLOCK, `${name}, ${game ?? "all games"}`, work);
  }
}, 60_000);

test("the page of the analytics, every block together", async () => {
  const run = async (block: (typeof analytics)[keyof typeof analytics], ...input: Parameters<typeof block>) => expect(await block(...input)).toMatchObject({ ok: true });
  const blocks = Object.values(analytics);
  for (const [name, period] of Object.entries(PERIODS))
    for (const game of [null, "magic"] as const) await quick(PAGE, `the analytics, ${name}, ${game ?? "all games"}`, () => Promise.all(blocks.map((block) => run(block, mario, { game, period }))));
}, 120_000);
