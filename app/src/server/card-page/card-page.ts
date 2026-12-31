import "server-only";
import * as contracts from "@/contracts/card-page.ts";
import { defineReading } from "../operation.ts";
import { headOf } from "./head.ts";
import { movementsPage, otherPrintingsPage } from "./lists.ts";
import { copiesOf } from "./owned.ts";
import { pricesOf } from "./prices.ts";

export const head = defineReading(contracts.head, async ({ subject, viewer, refuse }, { printingId }) => (await headOf(subject, viewer, printingId)) ?? refuse("notFound"));

export const prices = defineReading(contracts.prices, async ({ subject, viewer, refuse }, { printingId, days }) => ({
  versions: (await pricesOf(subject, viewer, printingId, days)) ?? refuse("notFound"),
}));

export const copies = defineReading(contracts.copies, async ({ subject, viewer, refuse }, { printingId }) => (await copiesOf(subject, viewer, printingId)) ?? refuse("notFound"));

export const movements = defineReading(
  contracts.movements,
  async ({ subject, viewer, refuse }, { printingId, page }) => (await movementsPage(subject, viewer, printingId, page)) ?? refuse("notFound"),
);

export const otherPrintings = defineReading(
  contracts.otherPrintings,
  async ({ subject, viewer, refuse }, { printingId, page }) => (await otherPrintingsPage(subject, viewer, printingId, page)) ?? refuse("notFound"),
);
