// State of the server. Server: WU-20 and WU-54. Screens: WU-21, WU-28, WU-31.
// Three questions: does the app work now, when did each source of data work the last time, and is there something that the administrator has to look at.

import { z } from "zod";
import { fileRoute, reading } from "./core.ts";
import { notFound } from "./errors.ts";
import { Day, Game, Moment } from "./values.ts";

/** Says "ok" when the app can read its database. Docker asks it every few seconds, so it needs no session. Without the database the status is 503. The header `x-app-build` has the build that is running. A page that is open asks too, before it reads itself again, and says for whom it was drawn: the status is 401 when the session is not of that person any more. */
export const check = fileRoute({
  name: "health.check",
  method: "GET",
  path: "/api/health",
  who: "guest",
  returns: ["text/plain"],
  input: z.strictObject({}),
});

/** The sources in the settings page. The text about what each one gives is on the screen, so a new source needs a sentence there too. */
export const SourceCode = z.enum(["cardmarket", "scryfall", "tcgdex", "ygoprodeck"]);

export const Source = z.strictObject({
  source: SourceCode,
  /**
   * "problem": the last try failed, or nothing good has arrived for three days, for the prices also when it is only one game. What arrived before is still shown.
   * "never": nothing has arrived yet, as on the first day of the server.
   */
  state: z.enum(["ok", "problem", "never"]),
  /** When the last good import ended. With "problem", the last good one of what does not work now: it can be old also when something else of the same source arrived today, and it is null when a first import has failed. */
  lastGood: Moment.nullable(),
});

/** When each source of cards and prices worked the last time, for the table in the settings. The page that adds copies reads it too, for `pricesSince`. Every person can read it. */
export const sources = reading({
  name: "health.sources",
  input: z.strictObject({}),
  output: z.strictObject({
    /** Always the same ones, in this order. */
    sources: z.array(Source).length(SourceCode.options.length),
    /** The first day with saved prices: no value exists before it. Null until the first prices arrive. */
    pricesSince: Day.nullable(),
  }),
});

/**
 * What the server does by itself, and its disk. "jobs" is the whole service of the daily work: when it does not run it has this line, and its
 * single parts have none. "disk" means that less than 10% of it is free, or that the folder of the photos cannot be read.
 */
export const ServerPart = z.enum(["jobs", "catalogue", "prices", "rates", "value", "alerts", "notices", "cleanup", "backup", "restoreTest", "disk"]);

export const Problem = z.strictObject({
  part: ServerPart,
  /** Whose cards or prices do not arrive. Null for the other parts. */
  game: Game.nullable(),
  /** When it worked the last time. Null when it never did, or one of its works never did, for example a first import that failed. Null also for the disk. */
  lastGood: Moment.nullable(),
});

/**
 * What does not work on the server, for the bell of the administrator. WU-54, step 10, says when each part has a line. An empty list is the normal answer.
 * A line stays as long as the problem lasts and goes away by itself, so it is never marked as read.
 */
export const problems = reading({
  name: "health.problems",
  who: "administrator",
  live: true,
  input: z.strictObject({}),
  /** In the order of `ServerPart`. */
  output: z.strictObject({ problems: z.array(Problem).max(20) }),
  errors: { notFound },
});
