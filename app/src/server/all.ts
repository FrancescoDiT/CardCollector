// Every operation that the server has. The route of the live readings, the undo and the tests look here, so a new domain adds one line.
// The file of a domain exports only operations. What another domain calls is in a file beside it, like copies/paid.ts.
import "server-only";
import type { Operation } from "@/contracts/core.ts";
import * as accounts from "./accounts/accounts.ts";
import * as analytics from "./analytics/analytics.ts";
import * as cardPage from "./card-page/card-page.ts";
import * as cards from "./cards/cards.ts";
import * as catalogue from "./catalogue/catalogue.ts";
import * as collections from "./collections/collections.ts";
import * as copies from "./copies/copies.ts";
import * as customSets from "./custom-sets/custom-sets.ts";
import * as deletedUsers from "./deleted-users/deleted-users.ts";
import * as files from "./exports/exports.ts";
import * as health from "./health/health.ts";
import * as images from "./images/images.ts";
import * as imports from "./imports/imports.ts";
import * as notices from "./notices/notices.ts";
import * as overview from "./overview/overview.ts";
import * as photos from "./photos/photos.ts";
import * as places from "./places/places.ts";
import * as sets from "./sets/sets.ts";
import * as settings from "./settings/settings.ts";
import * as trades from "./trades/trades.ts";
import * as wishes from "./wishes/wishes.ts";

const domains = { accounts, analytics, cardPage, cards, catalogue, collections, copies, customSets, deletedUsers, files, health, images, imports, notices, overview, photos, places, sets, settings, trades, wishes };

export const operations: readonly { contract: Operation }[] = Object.values(domains).flatMap((domain) => Object.values(domain));
