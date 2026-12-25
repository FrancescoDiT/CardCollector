// Every operation, by name. The server uses it to find a reading asked by the browser, the tests to look at all of them.

import * as accounts from "./accounts.ts";
import * as analytics from "./analytics.ts";
import * as cardPage from "./card-page.ts";
import * as cards from "./cards.ts";
import * as catalogue from "./catalogue.ts";
import * as changes from "./changes.ts";
import * as collections from "./collections.ts";
import * as copies from "./copies.ts";
import type { Operation } from "./core.ts";
import * as customSets from "./custom-sets.ts";
import * as deletedUsers from "./deleted-users.ts";
import * as exportFiles from "./exports.ts";
import * as health from "./health.ts";
import * as images from "./images.ts";
import * as importFiles from "./imports.ts";
import * as notices from "./notices.ts";
import * as overview from "./overview.ts";
import * as photos from "./photos.ts";
import * as places from "./places.ts";
import * as sets from "./sets.ts";
import * as settings from "./settings.ts";
import * as trades from "./trades.ts";
import * as wishes from "./wishes.ts";

/** By the name of their file. */
export const domains = {
  accounts, settings, catalogue, cards, copies, "card-page": cardPage, places, photos, images, collections, "custom-sets": customSets,
  sets, notices, wishes, trades, overview, analytics, imports: importFiles, exports: exportFiles, "deleted-users": deletedUsers, changes, health,
} as const;

export const isOperation = (value: unknown): value is Operation =>
  typeof value === "object" && value !== null && "kind" in value && "name" in value && "input" in value;

/** The operations of one file, by the name of their export. */
export const operationsIn = (domain: object) =>
  Object.entries(domain).filter((entry): entry is [string, Operation] => isOperation(entry[1]));

export const operations: ReadonlyMap<string, Operation> = new Map(
  Object.values(domains).flatMap((domain) => operationsIn(domain).map(([, operation]) => [operation.name, operation] as const)),
);
