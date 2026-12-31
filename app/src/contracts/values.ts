// The values that every contract uses: ids, days, amounts, texts, languages, counts, pages.

import { z } from "zod";

// ---------- ids ----------

const MAX_ID = "9223372036854775807";

/**
 * An id of the database is a bigint, and a number of JavaScript loses digits over 2^53. So it travels as text.
 * The brand makes the compiler refuse the id of a place where the id of a collection is expected.
 */
const id = <Name extends string>() =>
  z
    .string()
    .regex(/^[1-9][0-9]{0,18}$/)
    .refine((value) => value.length < MAX_ID.length || value <= MAX_ID)
    .brand<Name>();

export const SetId = id<"SetId">();
export const CardId = id<"CardId">();
export const PrintingId = id<"PrintingId">();
export const VariantId = id<"VariantId">();
export const HoldingId = id<"HoldingId">();
export const MovementId = id<"MovementId">();
export const ImportId = id<"ImportId">();
export const ImportDraftId = id<"ImportDraftId">();
export const CollectionId = id<"CollectionId">();
export const CustomSetId = id<"CustomSetId">();
export const PlaceId = id<"PlaceId">();
export const PhotoId = id<"PhotoId">();
export const WishId = id<"WishId">();
export const AlertId = id<"AlertId">();
export const SavedFilterId = id<"SavedFilterId">();
export const UserId = id<"UserId">();
/** A rarity of one game, the row of `catalog.rarity`. Its column is an integer, so the text is shorter than the others. */
export const RarityId = z.string().regex(/^[1-9][0-9]{0,8}$/).brand<"RarityId">();

/** Made by the browser with `newId()`, which works on a plain `http://` address too. It names one change, see docs/backend/01-architecture.md. */
export const ChangeId = z.uuid();

// ---------- days and moments ----------

/** A day of the calendar, "2026-12-24", without a time zone. "Today" is the one of the database, set to Europe/Rome. */
export const Day = z.iso.date();
/** The first collectible card game came out in that year, so a day before this one is a typing mistake. */
export const FIRST_DAY = "1993-01-01";
/** A day that a person gives to a copy. It cannot be after today either, but only the server knows which day it is (`futureDate`). */
export const PastDay = Day.refine((day) => day >= FIRST_DAY);
/** An instant, "2026-12-24T09:30:00.000Z", always in UTC. The screen shows it in the time zone of the person. */
export const Moment = z.iso.datetime();

/**
 * The periods of the charts and of the history, in days back from today, which is one of them: 30 goes from 29 days ago to today.
 * The charts of the value and the price line of a card (`cardPage.prices`) also have the day before the period, to compare with.
 */
export const Range = z.literal([7, 30, 90, 365]);

/**
 * The first day whose value is still to be computed, when it is before today. The daily program does it at its next pass.
 * Until then the charts are not right from this day on, and the screen says that they will follow. Null when they are up to date.
 */
export const WaitingFrom = Day.nullable();

// ---------- counts ----------

/** How many there are, zero included. */
export const Count = z.int().min(0);
/** How many copies in one change. */
export const Quantity = z.int().min(1).max(9999);
/** The most kinds of copy that one request can name: a selection of the card list, or what to look for in a binder. */
export const MAX_SELECTED = 500;

// ---------- amounts ----------

/** The currencies that a person can choose in the settings. */
export const Currency = z.enum(["EUR", "USD"]);

/**
 * An amount already in the currency of the person, "12.50". It is text because a price in a number of JavaScript is not exact.
 * `Intl.NumberFormat` formats this text without turning it into a number.
 */
export const Amount = z.string().regex(/^-?[0-9]{1,13}\.[0-9]{2}$/);

/** An amount that somebody typed, with the currency it was typed in. It stays as it is when the person changes currency. */
export const Money = z.strictObject({
  amount: z.string().regex(/^(0|[1-9][0-9]{0,9})\.[0-9]{2}$/),
  currency: Currency,
});

/**
 * An amount as somebody typed it, and the same one in the currency of the person. `amount` is null when there is no rate of exchange.
 * A page shows `amount`. The field that changes it shows `typed`, with its own currency, and sends it only when the person has written another one:
 * after a change of currency the converted amount is another limit.
 */
export const TypedAmount = z.strictObject({ typed: Money, amount: Amount.nullable() });

/**
 * A sum of values. The copies without a price, or without a rate of exchange, are not in `value`, and are counted beside it.
 * A missing price is never zero: with `priced` 0 and `unpriced` over 0 the screen shows "no price" and not the amount.
 * With both 0 there is nothing to add up, and the screen shows zero.
 */
export const Total = z.strictObject({
  value: Amount,
  /** Copies inside `value`. */
  priced: Count,
  /** Copies left out of `value`. */
  unpriced: Count,
});

// ---------- texts ----------

const noControls = /^[^\u0000-\u001f\u007f]*$/;
const noControlsButLines = /^[^\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]*$/;

/** One line, without spaces at the two ends. Empty is refused. */
export const line = (max: number) => z.string().trim().min(1).max(max).regex(noControls);
/** Some lines, that can be empty. */
export const paragraph = (max: number) => z.string().trim().max(max).regex(noControlsButLines);
/** What is typed in a search field. Two cells copied from a spreadsheet have a tab between them, and here it is a space. */
export const SearchText = z.string().overwrite((text) => text.replace(/[\u0000-\u001f\u007f]/g, " ")).trim().max(100);

/** The longest name, as in the forms of the mock. A number added by an undo, "Dragons (2)", has to fit too. */
export const NAME_LENGTH = 40;
/** The name of a collection, a custom set, a place, a saved filter. */
export const Name = line(NAME_LENGTH);
/** A note about a copy or a wish. When nothing is written it is null, and never an empty text. */
export const Note = paragraph(160).min(1);

// ---------- languages and games ----------

export const Game = z.enum(["yugioh", "pokemon", "magic"]);
/** The game chosen in the header. Null shows all of them. */
export const GameScope = Game.nullable().default(null);

/** Languages of the interface. */
export const InterfaceLanguage = z.enum(["it", "en"]);
/** Languages of a card, the rows of `catalog.language`. */
export const CardLanguage = z.enum(["it", "en", "de", "fr", "es", "pt", "ru", "ja", "ko", "zh-Hans", "zh-Hant"]);

/**
 * The name of a card or of a set, chosen by the server: in the language of the interface when the source has it, otherwise in English.
 * `lang` is the language of this text. When it is not the one of the interface, the screen marks the name and tells it to screen readers.
 */
export const LocalName = z.strictObject({ text: z.string().min(1), lang: CardLanguage });

// ---------- a copy ----------

/** Best to worst, the rows of `market.card_condition`. */
export const Condition = z.enum(["MT", "NM", "EX", "GD", "LP", "PL", "PO"]);
/** The rows of `catalog.finish`. */
export const Finish = z.enum(["normal", "holo", "reverse", "foil", "etched", "lenticular", "metal"]);
export const Edition = z.enum(["none", "unlimited", "first", "limited"]);
/** The three ways to see the card list. The address of the page says which one, otherwise the settings do. */
export const CardView = z.enum(["grid", "table", "binder"]);
/** How copies come in or go out. The first four add, or give back when they were wrong. */
export const MovementKind = z.enum(["purchase", "pack", "trade", "gift", "sale", "loss", "correction"]);
/** The ways that bring a copy in, for the forms that add. */
export const ArrivalKind = MovementKind.extract(["purchase", "pack", "trade", "gift"]);

// ---------- pages of a list ----------

/** Rows for each page of a list. The server decides it, so a request cannot ask for everything. */
export const PAGE_SIZE = 60;
export const PageNumber = z.int().min(1).max(100_000).default(1);

/** A page of a list. A page after the last one is empty, and is not an error. */
export const pageOf = <Item extends z.ZodType>(item: Item) =>
  z.strictObject({
    items: z.array(item).max(PAGE_SIZE),
    page: z.int().min(1),
    /** At least 1, also when the list is empty. */
    pages: z.int().min(1),
    /** All the rows, on every page. */
    total: Count,
  });
