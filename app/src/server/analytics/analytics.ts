import "server-only";
import * as contracts from "@/contracts/analytics.ts";
import { defineReading } from "../operation.ts";
import { cents, growthOf, written } from "./cents.ts";
import { endsOf } from "./change.ts";
import { daysOf, hadPrices, oldPricesOn, valueByDay } from "./history.ts";
import { mixOn } from "./mix.ts";
import { addedIn, kindsIn } from "./movements.ts";
import { moversIn } from "./movers.ts";
import { binderNow, copiesOfOthers, endOf } from "./owned.ts";
import { canCompare } from "./period.ts";
import { spentOn } from "./spent.ts";
import { topOn } from "./top.ts";

export const headline = defineReading(contracts.headline, async ({ subject, viewer }, { game, period }) => {
  const { days, waitingFrom } = await daysOf(subject, viewer, period);
  const [ends, later, copiesOfOtherGames, had] = await Promise.all([
    endsOf(subject, viewer, game, days), endOf(days) === null ? null : binderNow(subject, viewer, game), copiesOfOthers(subject, game), hadPrices(subject, game),
  ]);
  const { copies, cards, value, priced, startCopies, startValue, added, removed, fromCards } = ends;
  const now = later?.all ?? { copies, value, priced };
  const amount = cents(value.value) - cents(startValue.value);
  const compared = canCompare(days);
  return {
    period: days, copies, cards, value, start: compared ? { copies: startCopies, value: startValue } : null,
    change: compared ? { amount: written(amount), growth: growthOf(amount, cents(startValue.value)), fromPrices: written(amount - cents(fromCards)), fromCards } : null,
    added, removed, now: { copies: now.copies, value: now.value }, copiesOfOtherGames, hasPrices: had || now.priced, pricesDay: viewer.pricesDay, waitingFrom,
  };
});

export const value = defineReading(contracts.value, async ({ subject, viewer }, { game, period }) => {
  const { days, waitingFrom } = await daysOf(subject, viewer, period);
  const now = endOf(days) === null ? binderNow(subject, viewer, game) : null;
  const { points, owned, games, gamesWithoutPrices } = await valueByDay(subject, viewer, game, days, waitingFrom, now);
  const old = await oldPricesOn(days, owned);
  return { points: points.map((point) => ({ ...point, oldPrices: old.has(point.day) })), games, gamesWithoutPrices };
});

export const added = defineReading(contracts.added, async ({ subject, viewer }, { game, period }) => {
  const { days } = await daysOf(subject, viewer, period);
  return addedIn(subject, game, days);
});

export const kinds = defineReading(contracts.kinds, async ({ subject, viewer }, { game, period }) => {
  const { days } = await daysOf(subject, viewer, period);
  return kindsIn(subject, viewer, game, days);
});

export const movers = defineReading(contracts.movers, async ({ subject, viewer }, { game, period }) => {
  const { days } = await daysOf(subject, viewer, period);
  return moversIn(subject, viewer, game, days);
});

export const spent = defineReading(contracts.spent, async ({ subject, viewer }, { game, period }) => {
  const { days } = await daysOf(subject, viewer, period);
  return spentOn(subject, viewer, game, days);
});

export const mix = defineReading(contracts.mix, async ({ subject, viewer }, { game, period }) => {
  const { days } = await daysOf(subject, viewer, period);
  return mixOn(subject, viewer, game, days);
});

export const top = defineReading(contracts.top, async ({ subject, viewer }, { game, period }) => {
  const { days } = await daysOf(subject, viewer, period);
  return topOn(subject, viewer, game, days);
});
