// Settings and frame of the app. Server: WU-42. Screens: WU-21, WU-22, WU-31, WU-33, and every screen for the frame.
// One list serves the settings page, the check before saving and the reading of the database, so they never offer different things.

import { z } from "zod";
import { reading, writing } from "./core.ts";
import { CardView, Condition, Currency, Day, InterfaceLanguage, Range } from "./values.ts";

// ---------- the list ----------

type Rest = {
  /** The column of `portfolio.app_user` that holds it. Without one it is a key of `ui_settings`. The person never sees the difference. */
  column?: "ui_lang" | "default_card_lang" | "default_condition" | "keep_copies" | "currency";
  /** "Back to defaults" leaves it as it is. */
  stays?: true;
  /** The server chooses names, pictures, amounts or notices with it, so the screen asks the page again after a change. */
  rereads?: true;
  /** The login and the registration use it too, from a cookie of the browser, because there nobody is signed in. */
  atLogin?: true;
};

/** A setting: the values it can have, the one of a new user, and what is special about it. */
const setting = <Schema extends z.ZodType>(schema: Schema, start: z.output<Schema>, rest: Rest = {}) => ({ schema, start, rest });

/** The allowed values are those of docs/frontend/03-design-system.md, the starting ones those of docs/frontend/05-decisions.md. */
export const SETTINGS = {
  mode: setting(z.enum(["dark", "light", "system"]), "system", { atLogin: true }),
  palette: setting(z.enum(["playmat", "graphite", "foil", "felt"]), "playmat", { atLogin: true }),
  /** Null follows the palette. It is a choice too, so it is saved as null and is not the same as a missing key. */
  accentHue: setting(z.int().min(0).max(359).nullable(), 209, { atLogin: true }),
  font: setting(z.enum(["archivo", "geist", "bricolage"]), "archivo", { atLogin: true }),
  radius: setting(z.enum(["square", "soft", "round"]), "soft", { atLogin: true }),
  density: setting(z.enum(["comfortable", "compact"]), "comfortable", { atLogin: true }),

  nav: setting(z.enum(["sidebar", "top", "dock"]), "sidebar"),
  /** The first block of the overview. */
  home: setting(z.enum(["value", "binder", "releases"]), "binder"),

  /** How the card list opens. */
  cardView: setting(CardView, "grid"),
  cardSize: setting(z.enum(["s", "m", "l"]), "l"),
  cardInfo: setting(z.enum(["art", "essential", "full"]), "art"),
  cardHover: setting(z.enum(["none", "lift", "glare", "holo"]), "holo"),

  backdrop: setting(z.enum(["none", "aurora", "dots", "silk", "galaxy", "topography"]), "topography", { atLogin: true }),
  animatedNumbers: setting(z.boolean(), true),

  uiLang: setting(InterfaceLanguage, "en", { column: "ui_lang", rereads: true, atLogin: true }),
  /** Of new cards, and of the pictures of the cards still to get, see `Picture`. */
  defaultCardLang: setting(z.enum(["it", "en"]), "it", { column: "default_card_lang", rereads: true }),
  defaultCondition: setting(Condition.extract(["MT", "NM", "EX", "GD"]), "NM", { column: "default_condition" }),
  /** Copies of a card to keep before the free ones count as duplicates. */
  keepCopies: setting(z.int().min(1).max(4), 1, { column: "keep_copies", rereads: true }),

  currency: setting(Currency, "EUR", { column: "currency", rereads: true }),
  /** Days shown by a chart when it opens. */
  defaultRange: setting(Range, 365),
  /** Covers every amount on the screen. The server sends the amounts all the same. */
  hideValues: setting(z.boolean(), false, { stays: true }),

  /** Price alerts, and the limits of the wishes. */
  "notice.prices": setting(z.boolean(), true, { stays: true, rereads: true }),
  "notice.yugioh.announced": setting(z.boolean(), true, { stays: true, rereads: true }),
  "notice.yugioh.released": setting(z.boolean(), true, { stays: true, rereads: true }),
  // "notice.pokemon.announced" does not exist: TCGdex lists a set only when it is out. The page has no switch for it.
  "notice.pokemon.released": setting(z.boolean(), true, { stays: true, rereads: true }),
  "notice.magic.announced": setting(z.boolean(), true, { stays: true, rereads: true }),
  "notice.magic.released": setting(z.boolean(), true, { stays: true, rereads: true }),
};

type List = typeof SETTINGS;
export type SettingName = keyof List;

const each = <Value>(value: (one: List[SettingName]) => Value) =>
  Object.fromEntries(Object.entries(SETTINGS).map(([name, one]) => [name, value(one)]));

/** Every setting, always with a value. */
export const Settings = z.strictObject(each(({ schema }) => schema) as { [Name in SettingName]: List[Name]["schema"] });
export type Settings = z.output<typeof Settings>;

/** What a new user finds. */
export const startingSettings = each(({ start }) => start) as Settings;

/** The names with one of the marks of the list, for example the ones that the login uses. */
export const settingsThat = (mark: "stays" | "rereads" | "atLogin" | "column") =>
  (Object.keys(SETTINGS) as SettingName[]).filter((name) => SETTINGS[name].rest[mark] !== undefined);

/**
 * The settings from what is saved. It never fails: a missing key, or a value that is not allowed any more, takes the starting value,
 * and a key that is not in the list is left out. So a version of the app can add or remove a setting without touching the database.
 */
export function settingsFrom(saved: Readonly<Record<string, unknown>>): Settings {
  const read = Object.entries(SETTINGS).map(([name, { schema, start }]) => {
    const value = schema.safeParse(saved[name]);
    return [name, value.success ? value.data : start];
  });
  return Object.fromEntries(read) as Settings;
}

/** False when "back to defaults" has nothing to do, so its button is off. */
export const canReset = (settings: Settings) =>
  (Object.keys(SETTINGS) as SettingName[]).some((name) => !SETTINGS[name].rest.stays && settings[name] !== SETTINGS[name].start);

// ---------- the frame ----------

/** What every page needs before anything else: who is signed in, the settings, which day it is. It comes with the check of the session, in the same query. */
export const frame = reading({
  name: "settings.frame",
  input: z.strictObject({}),
  output: z.strictObject({
    userName: z.string(),
    /** Shows the links and the switch of the administrator. The server checks the role again at every call. */
    administrator: z.boolean(),
    settings: Settings,
    /** The day of the server. It fills the field of the date and is the last day that a copy can have. */
    today: Day,
    /** The day of the exchange rate behind the amounts. Null with the euro, and while no rate was loaded. */
    rateOn: Day.nullable(),
    /** The day of the prices in use, the oldest one when the games have different days. Null without any price. When it is old, every page with amounts says it. */
    pricesDay: Day.nullable(),
  }),
});

// ---------- changes ----------

/** Saves the settings that the person has just changed, one or more. The others stay as they are, also when another window changed them. */
export const change = writing({
  name: "settings.change",
  // The screen already shows the choice. After a setting marked `rereads` it asks for the page again.
  redraws: false,
  input: Settings.partial().refine((patch) => Object.keys(patch).length > 0),
  output: z.strictObject({}),
});

/** Puts every setting back to its starting value, except "hide the values" and the notices. */
export const reset = writing({
  name: "settings.reset",
  undo: true,
  input: z.strictObject({}),
  output: z.strictObject({}),
});
