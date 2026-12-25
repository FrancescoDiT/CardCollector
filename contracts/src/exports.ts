// Export of everything that the person has saved. Server: WU-52. Screens: WU-29.
// It is always the whole binder, whatever game is chosen, in two files: JSON for everything, CSV for a spreadsheet. The photos are in neither.

import { z } from "zod";
import { fileRoute, reading } from "./core.ts";
import { Count } from "./values.ts";

/** What the files would have inside, for the buttons in the settings. */
export const summary = reading({
  name: "exports.summary",
  input: z.strictObject({}),
  output: z.strictObject({
    /** True when the person has saved nothing at all, not even a place or a wish. */
    nothing: z.boolean(),
    copies: Count,
    /** Same version, language and condition. The CSV has one row for each, or two when only some of its copies have a price. */
    kindsOfCopy: Count,
  }),
});

/** Everything that the person has saved, in one JSON file. The photos are not inside, only their names. */
export const everything = fileRoute({
  name: "exports.everything",
  method: "GET",
  path: "/api/export/everything",
  returns: ["application/json"],
  input: z.strictObject({}),
});

/** The owned cards for a spreadsheet, one row for each version, language and condition, or two when only some of the copies have a price. Titles and words are in the language of the interface. */
export const cards = fileRoute({
  name: "exports.cards",
  method: "GET",
  path: "/api/export/cards",
  returns: ["text/csv"],
  input: z.strictObject({}),
});
