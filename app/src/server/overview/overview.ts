import "server-only";
import * as contracts from "@/contracts/overview.ts";
import { Game } from "@/contracts/values.ts";
import { cents, growthOf } from "../analytics/cents.ts";
import { daysOf, valueByDay } from "../analytics/history.ts";
import { binderNow, copiesOfOthers } from "../analytics/owned.ts";
import { canCompare } from "../analytics/period.ts";
import { ownedCardsById } from "../cards/owned-cards.ts";
import { covers } from "../collections/covers.ts";
import { defineReading } from "../operation.ts";
import { nearestToComplete } from "../sets/progress.ts";
import { setRows } from "../sets/rows.ts";
import { pricesReached } from "../wishes/reached.ts";
import { addedAfter, copiesByRarity, copiesOf, lastRegistered } from "./copies.ts";
import { mostPrecious } from "./most-precious.ts";

export const binder = defineReading(contracts.binder, async ({ subject }, { game }) => {
  const [mine, copiesOfOtherGames] = await Promise.all([copiesOf(subject, game), copiesOfOthers(subject, game)]);
  return { ...mine, copiesOfOtherGames };
});

export const value = defineReading(contracts.value, async ({ subject, viewer }, { game, days: range }) => {
  const { days, waitingFrom } = await daysOf(subject, viewer, { days: range });
  const reading = binderNow(subject, viewer, game);
  const [{ all: now }, { points }, added] = await Promise.all([reading, valueByDay(subject, viewer, game, days, waitingFrom, reading), addedAfter(subject, game, days)]);
  const { base, from } = days;
  const start = cents(points[0]!.total ?? "0.00");
  return {
    value: now.value, copies: now.copies, cards: now.cards, free: now.free, inCollections: now.copies - now.free, added, base,
    clipped: base === from, // there is no evening before the period
    growth: canCompare(days) ? growthOf(cents(now.value.value) - start, start) : null,
    points: points.map(({ day, total }) => ({ day, value: total })), pricesDay: viewer.pricesDay, waitingFrom,
  };
});

/** The days of the small lines. */
const LINE = { days: 90 } as const;

export const games = defineReading(contracts.games, async ({ subject, viewer }) => {
  const { days, waitingFrom } = await daysOf(subject, viewer, LINE);
  const reading = binderNow(subject, viewer, null);
  const [now, { points, games: priced }, first] = await Promise.all([
    reading, valueByDay(subject, viewer, null, days, waitingFrom, reading), mostPrecious(subject, viewer, null, 1, "game"),
  ]);
  return {
    games: Game.options.map((game) => {
      const { copies, value } = now.games[game];
      const top = first.find((card) => card.game === game);
      const line = priced.includes(game) ? points.flatMap((point) => point[game] ?? []) : [];
      return { game, copies, value, line, top: top ? { printing: top.printing, lang: top.lang } : null };
    }),
  };
});

export const topCards = defineReading(contracts.topCards, async ({ subject, viewer }, { game }) => ({
  items: (await mostPrecious(subject, viewer, game, 9)).map(({ game: _, ...card }) => card),
}));

const LOOK_AT = 6;

/** The lines are the ones of the bell, only fewer. */
export const lookAt = defineReading(contracts.lookAt, async ({ subject, viewer }, { game }) => {
  const reached = await pricesReached(subject, viewer, game);
  const alerts = reached.alerts.slice(0, LOOK_AT);
  return { alerts, wishes: reached.wishes.slice(0, LOOK_AT - alerts.length) };
});

export const lastAdded = defineReading(contracts.lastAdded, async ({ subject, viewer }, { game }) => ({
  items: await ownedCardsById(subject, viewer, await lastRegistered(subject, game, 12)),
}));

const COLLECTIONS = 8;

export const collections = defineReading(contracts.collections, async ({ subject, viewer }, { game }) => {
  const all = await covers(subject, viewer, game);
  const items = all.slice(0, COLLECTIONS).map(({ collectionId, name, hue, copies, value }) => ({ collectionId, name, hue, copies, value }));
  return { items, others: all.length - items.length };
});

const RELEASES = 4;

export const releases = defineReading(contracts.releases, async ({ subject, viewer }, { game }) => {
  const [out, coming] = await Promise.all((["released", "coming"] as const).map(async (part) => {
    const { rows } = await setRows(subject, viewer, { game, part, mainOnly: true }, RELEASES);
    return rows.map(({ setId, game, code, name, releasedOn, symbol, progress }) => ({ setId, game, code, name, releasedOn, symbol, cards: progress.places || null }));
  }));
  return { out: out!, coming: coming! };
});

export const completion = defineReading(contracts.completion, ({ subject, viewer }, { game }) => nearestToComplete(subject, viewer, game, 8));

export const rarities = defineReading(contracts.rarities, async ({ subject }, { game }) => ({ items: await copiesByRarity(subject, game, 7) }));
