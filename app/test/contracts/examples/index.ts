// The examples of every file, by the name of the file.

import { examples as accounts } from "./accounts.ts";
import { examples as analytics } from "./analytics.ts";
import { examples as cardPage } from "./card-page.ts";
import { examples as cards } from "./cards.ts";
import { examples as catalogue } from "./catalogue.ts";
import { examples as changes } from "./changes.ts";
import { examples as collections } from "./collections.ts";
import { examples as copies } from "./copies.ts";
import { examples as customSets } from "./custom-sets.ts";
import { examples as deletedUsers } from "./deleted-users.ts";
import { examples as exportFiles } from "./exports.ts";
import { examples as health } from "./health.ts";
import { examples as images } from "./images.ts";
import { examples as importFiles } from "./imports.ts";
import { examples as notices } from "./notices.ts";
import { examples as overview } from "./overview.ts";
import { examples as photos } from "./photos.ts";
import { examples as places } from "./places.ts";
import { examples as sets } from "./sets.ts";
import { examples as settings } from "./settings.ts";
import { examples as trades } from "./trades.ts";
import { examples as wishes } from "./wishes.ts";

export const examples: Record<string, Record<string, { input: unknown; output: unknown; refusals?: Record<string, unknown> }>> = {
  accounts,
  settings,
  catalogue,
  cards,
  copies,
  "card-page": cardPage,
  places,
  photos,
  images,
  collections,
  "custom-sets": customSets,
  sets,
  notices,
  wishes,
  trades,
  overview,
  analytics,
  imports: importFiles,
  exports: exportFiles,
  "deleted-users": deletedUsers,
  changes,
  health,
};
