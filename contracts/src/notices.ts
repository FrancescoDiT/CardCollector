// Notices and calendar. Server: WU-49. Screens: WU-31, WU-32.
// The bell puts together what deserves a look: prices that were reached, expansions that came out or were announced.
// The calendar is an address without a login that a calendar program reads by itself. It says only when the expansions come out.

import { z } from "zod";
import { PrintingBrief, SetBrief, Version } from "./cards-in-common.ts";
import { fileRoute, reading, writing } from "./core.ts";
import { notFound } from "./errors.ts";
import { AlertId, Count, Day, Game, GameScope, InterfaceLanguage, Moment, Money, PrintingId, SetId, UserId, VariantId } from "./values.ts";
import { AlertDirection } from "./wishes.ts";

/** The most lines of one kind. The next ones appear when these have been read, or on the page that the kind links to. */
const MOST = 60;

// ---------- the bell ----------

/** What a line is about. The day is there because the same alert can be reached again: a line read today must not hide the next one. */
export const NoticeKey = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("alert"), alertId: AlertId, day: Day }),
  /** All the wishes for one card whose limit was reached on that day. */
  z.strictObject({ kind: z.literal("wish"), printingId: PrintingId, day: Day }),
  z.strictObject({ kind: z.literal("released"), setId: SetId }),
  z.strictObject({ kind: z.literal("announced"), setId: SetId }),
  /** Somebody made an account. Only the administrator has these lines, and only for them this key marks something. */
  z.strictObject({ kind: z.literal("registered"), userId: UserId }),
]);

/**
 * A price that was reached. The two amounts are in the currency of the limit, as they were on the day of `key`, so they can be compared.
 * The line can be some weeks old: the sentence names that day, and says "today" only when it is today.
 */
const PriceReached = z.strictObject({
  key: NoticeKey,
  unread: z.boolean(),
  printing: PrintingBrief,
  /** The version to open. */
  variantId: VariantId,
  /** The version to name. Null when there is nothing to tell apart: the card has only one, or the wishes are for different ones. */
  version: Version.nullable(),
  price: Money,
  limit: Money,
});

/** The price of a version went above or below the threshold of an alert. */
export const AlertNotice = PriceReached.extend({ direction: AlertDirection });
/** The price of a card is at the limit of some wishes, or below it. With several wishes the amounts are those of the lowest price. */
export const WishNotice = PriceReached.extend({ wishes: z.int().min(1) });
export const SetNotice = z.strictObject({ key: NoticeKey, unread: z.boolean(), set: SetBrief });
/** A new account, with its name and its moment. It opens the list of the accounts (`accounts.list`). */
export const AccountNotice = z.strictObject({ key: NoticeKey, unread: z.boolean(), name: z.string(), registeredAt: Moment });

/**
 * What is in the bell: each kind on its own, only what the settings of the person ask for.
 * A line stays until it is read, and at least for 30 days. The two kinds about prices and the released sets start from the newest, the other sets from the closest.
 * With more lines of one kind than fit, the unread ones have the place first.
 */
export const list = reading({
  name: "notices.list",
  live: true,
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({
    /** On every line, also the ones that are not here. */
    unread: Count,
    /** The new accounts, whatever game is chosen. Empty for everybody except the administrator. */
    registered: z.array(AccountNotice).max(MOST),
    alerts: z.array(AlertNotice).max(MOST),
    wishes: z.array(WishNotice).max(MOST),
    /** A set with a reminder is here also when the notices of its game are off. */
    released: z.array(SetNotice).max(MOST),
    /** The sets that come out in the next 14 days. */
    coming: z.array(SetNotice).max(MOST),
    /** The sets that a source has just started to list, and that come out later or without a date yet. */
    announced: z.array(SetNotice).max(MOST),
    /** The other sets with a reminder. They are here to be found, so they are never unread. */
    followed: z.array(SetNotice).max(MOST),
    /** The next release, only when none comes in the next 14 days. */
    next: SetBrief.nullable(),
  }),
});

/** The number on the bell. It is on every page, so it is asked on its own, and again when the window comes back in front. */
export const unread = reading({
  name: "notices.unread",
  live: true,
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({ unread: Count }),
});

/** Marks some lines as read: one when it is opened, all the ones on the screen with "mark all as read". A line that arrived in the meantime stays unread. A new account marks the older ones too. */
export const markRead = writing({
  name: "notices.markRead",
  // The bell and the overview take away the dots by themselves and ask `notices.unread` again. The open list must not change under the pointer.
  redraws: false,
  input: z.strictObject({ keys: z.array(NoticeKey).min(1).max(6 * MOST) }),
  output: z.strictObject({}),
});

// ---------- the calendar ----------

/** The private part of the address, `/api/calendar/<code>?games=yugioh,magic&lang=it`. Whoever has it can read the calendar, and nothing else. */
export const CalendarCode = z.uuid();

/** The games of a calendar, "yugioh,magic", as they are written in the address. */
const GamesInAddress = z
  .string()
  .max(40)
  .transform((text) => text.split(","))
  .pipe(z.array(Game).min(1).max(3));

/** What a calendar has inside: every release to come, and those of the last 12 months. */
const content = { games: GamesInAddress, lang: InterfaceLanguage };

/** What the window of the calendar shows: the private code when there is one, and how many releases each game puts inside. */
export const calendar = reading({
  name: "notices.calendar",
  live: true,
  input: z.strictObject({}),
  output: z.strictObject({
    /** Null when the person has no address yet, or removed it. */
    code: CalendarCode.nullable(),
    /** Always the three games. The window adds up the chosen ones. */
    games: z.array(z.strictObject({ game: Game, sets: Count, coming: Count })).length(3),
  }),
});

/** Gives the person an address for the calendar. With an address already there, for example from another window, the answer is that one. */
export const createCalendar = writing({
  name: "notices.createCalendar",
  redraws: false,
  input: z.strictObject({}),
  output: z.strictObject({ code: CalendarCode }),
});

/** Makes a new address and stops the old one at once. The calendars that use the old one have to be added again, so the screen asks first. */
export const replaceCalendar = writing({
  name: "notices.replaceCalendar",
  redraws: false,
  input: z.strictObject({}),
  output: z.strictObject({ code: CalendarCode }),
});

/** Stops the address. The calendars that use it are not updated any more, so the screen asks first. */
export const removeCalendar = writing({
  name: "notices.removeCalendar",
  redraws: false,
  input: z.strictObject({}),
  output: z.strictObject({}),
});

/** The releases of some games as a file, for who wants them once and without an address. */
export const downloadCalendar = fileRoute({
  name: "notices.downloadCalendar",
  method: "GET",
  path: "/api/calendar",
  returns: ["text/calendar"],
  input: z.strictObject(content),
});

/** The same releases for a calendar program, which reads the address by itself and has no login. A code that is wrong, old or badly written gets the same answer. */
export const calendarFeed = fileRoute({
  name: "notices.calendarFeed",
  who: "guest",
  method: "GET",
  path: "/api/calendar/{code}",
  returns: ["text/calendar"],
  // Only its length is checked here, or a badly written code would have another answer.
  input: z.strictObject({ code: z.string().max(100), ...content }),
  errors: { notFound },
});
