// Import of the cards from a file. Server: WU-52. Screens: WU-29.
// An import goes in steps: the file, its columns, the card of each row, the yes. Until the yes the rows are in a draft on the server,
// and nothing of them counts as owned. Each person has one draft, so the steps go on after a reload or on another device.

import { z } from "zod";
import { MAX_VERSIONS, PrintingBrief, Version } from "./cards-in-common.ts";
import { fileRoute, reading, writing } from "./core.ts";
import { changedMeanwhile, fileTooLarge, futureDate, notFound, nothing } from "./errors.ts";
import {
  Amount, ArrivalKind, CardLanguage, Condition, Count, Currency, Day, ImportDraftId, ImportId, line, LocalName, Money, PageNumber, pageOf, PastDay, PrintingId,
  Quantity, Total,
} from "./values.ts";

/** Also checked in the browser, before the file leaves. */
export const MAX_FILE_BYTES = 5_000_000;
export const MAX_ROWS = 20_000;
export const MAX_COLUMNS = 60;
/** The cards that can be chosen for one row. The others are only counted: a set or a number in the file finds the right one. */
export const MAX_CARDS_TO_CHOOSE = 50;

// ---------- refusals ----------

/** The file is not a text. A file of Excel is like this, and has to be saved as CSV first. */
export const notText = nothing;
/** There is no text at all. A file with only the names of the columns is accepted, and has zero rows. */
export const emptyFile = nothing;
export const tooManyRows = z.strictObject({ limit: z.int().min(1) });
export const tooManyColumns = z.strictObject({ limit: z.int().min(1) });

// ---------- the draft ----------

export const ImportSeparator = z.enum([";", ",", "\t"]);

/**
 * What a column can be. `set` is the printed code of the expansion or its name, `setName` is only the name, for the files that have both.
 * `detail` is a stamp or a pattern, the word "jumbo" for the size, or both. The CSV export writes all of them, so it can come back in.
 */
export const ImportField = z.enum([
  "code", "name", "set", "setName", "number", "game", "rarity", "language", "condition", "finish", "edition", "detail", "quantity", "price", "date", "kind",
]);

export const ImportColumn = z.strictObject({
  /** The name in the first line. Null when the first line is already a card. */
  title: z.string().max(100).nullable(),
  /** Null when the column is not used. A field belongs to one column only. */
  field: ImportField.nullable(),
  /** The first values that are not empty, to see what is inside. */
  values: z.array(z.string().max(100)).max(3),
});

export const ImportCounts = z.strictObject({
  rows: Count,
  /** Rows that the yes brings in, and the copies in them. */
  ready: Count,
  copies: Count,
  /** Rows that wait for a choice of the person. */
  choose: Count,
  /** Rows without a card in the catalogue. */
  missing: Count,
  /** Rows with something that cannot be read or is not allowed. */
  bad: Count,
  /** Ready rows that the binder already has: same version, language and condition, in at least that number. When they are most of the rows the file was probably imported before. */
  alreadyThere: Count,
});

/** The summary after the yes. Nothing is lost in silence: `rows` and `leftOut` together are all the rows of the file. */
export const ImportDone = z.strictObject({
  importId: ImportId,
  rows: z.int().min(1),
  copies: z.int().min(1),
  /** How many of `rows` have a card chosen by hand. */
  chosen: Count,
  leftOut: Count,
  /** What the imported copies are worth today. */
  value: Total,
});

const ImportTurn = z.int().min(1);

export const ImportDraft = z.strictObject({
  draftId: ImportDraftId,
  /**
   * Grows by one at each change of the draft or of its rows. The yes sends it back, so nothing is imported that the person has not seen. When an
   * answer skips a number, another window has changed something in between, and the page is read again.
   */
  turn: ImportTurn,
  /** Null when the text was typed or pasted. */
  fileName: z.string().max(255).nullable(),
  separator: ImportSeparator,
  /** True when the first line has the names of the columns. */
  header: z.boolean(),
  columns: z.array(ImportColumn).min(1).max(MAX_COLUMNS),
  /** Used for the rows where the file says nothing. A new file starts from today and from a purchase. The language and the condition come from the settings of the person. */
  day: Day,
  /** For the rows that do not say how the copy arrived. One of them with a price is a purchase, whatever is chosen here. */
  kind: ArrivalKind,
  /** Of the prices that do not say theirs, with a sign or in the title of the column. It is the one of the person when the file was opened. The screen writes it before the yes. */
  currency: Currency,
  /** Null while no column is a code, a name or a number, because then no card can be looked for. */
  counts: ImportCounts.nullable(),
  /** Null until the yes, and null again when the import is undone or cancelled. */
  done: ImportDone.nullable(),
});

// ---------- its rows ----------

export const ImportState = z.enum(["ready", "choose", "missing", "bad"]);

export const ImportProblem = z.strictObject({
  field: ImportField,
  problem: z.enum([
    /** The text is not a number of copies, a language, a condition, a price, a date, a kind that the app knows. A date before `FIRST_DAY` is not one either. */
    "quantity", "language", "condition", "price", "date", "kind",
    /** The text is neither a finish nor an edition. */
    "version",
    /** The card does not exist in that finish or edition. `versions` of the row says which ones exist. */
    "variant",
    /** The day is after today. */
    "future",
    /** The kind is a sale, a loss or a correction. A file only brings copies in. */
    "out",
  ]),
});

/** A card among the ones to choose from. The screen shows the name when they are different, and the rarity when it is the same. */
export const ImportCandidate = z.strictObject({
  printingId: PrintingId,
  name: LocalName,
  /** The code to show, as in `PrintingBrief`. */
  code: z.string(),
  rarity: z.string().nullable(),
  /** Of its first version. Null is "no price". */
  price: Amount.nullable(),
});

export const ImportRow = z.strictObject({
  /** Line of the file where the row starts, from 1. */
  line: z.int().min(1),
  state: ImportState,
  /** What the file says, only for the columns in use. */
  cells: z.array(z.strictObject({ field: ImportField, text: z.string().max(200) })).max(ImportField.options.length),
  /** How the card was found. A card found only by its name is worth a second look, and the screen says it. */
  foundBy: z.enum(["code", "name"]).nullable(),
  /** The card that will be imported, or the one with the problem. Its picture is the one in `lang` when there is one. */
  printing: PrintingBrief.nullable(),
  version: Version.nullable(),
  /** All the versions of the card. */
  versions: z.array(Version).max(MAX_VERSIONS),
  /** From here to `kind`: what will be saved. A field with a problem has the value used when the file says nothing, and the screen shows its text instead. */
  quantity: Quantity,
  lang: CardLanguage,
  condition: Condition,
  /** What each copy cost. Null when the file does not say it, and when it says that the copy was not bought: only a purchase has a price. */
  paid: Money.nullable(),
  day: Day,
  kind: ArrivalKind,
  problems: z.array(ImportProblem).max(ImportField.options.length),
  /** Why the person has to choose the card, or null. It stays after the choice, so the choice can be changed. */
  doubt: z
    .strictObject({
      /** "many": more than one card fits. "conflict": the code and the name are of different cards. "code": the name exists, but not with that number. */
      reason: z.enum(["many", "conflict", "code"]),
      /** The newest first. */
      cards: z.array(ImportCandidate).max(MAX_CARDS_TO_CHOOSE),
      /** How many more fit and are not in `cards`. */
      others: Count,
    })
    .nullable(),
});

// ---------- the steps ----------

/**
 * Reads a file, or the text of the box, and looks for its cards. It takes the place of the draft that was there.
 * The body is the file as it is, always sent as `text/csv`, because the type that a computer gives to these files changes with the programs installed.
 */
export const upload = fileRoute({
  name: "imports.upload",
  method: "POST",
  path: "/api/import",
  sends: { types: ["text/csv"], maxBytes: MAX_FILE_BYTES },
  input: z.strictObject({
    /** Null for the text of the box. */
    fileName: line(255).nullable().default(null),
    /**
     * The draft whose text was corrected in the box. The separator and the columns stay when the first line is still the same, or is a card
     * both before and after. A card chosen by hand stays with its row, when the text of that row is still there and the card still fits. The
     * day and the kind for the rows without them always stay. So does the order of day and month, unless the dates now show the other one.
     */
    corrects: ImportDraftId.nullable().default(null),
  }),
  output: ImportDraft,
  // The first two only with `corrects`: that draft is not there any more, or it was changed or brought in from another window.
  errors: { notFound, changedMeanwhile, fileTooLarge, notText, emptyFile, tooManyRows, tooManyColumns },
});

/** The import that this person has started, also from another device. After the yes it has the summary, until another file is opened or the clean up of the night. */
export const draft = reading({
  name: "imports.draft",
  input: z.strictObject({}),
  output: z.strictObject({ draft: ImportDraft.nullable() }),
});

/** The text of the draft, for the box where the person corrects it. It can be as large as the file, so the browser asks for it only when the box opens. */
export const text = fileRoute({
  name: "imports.text",
  method: "GET",
  path: "/api/import/{draftId}/text",
  returns: ["text/csv"],
  input: z.strictObject({ draftId: ImportDraftId }),
  errors: { notFound },
});

/**
 * Corrects how the file is read, and looks for the cards again. A card chosen by hand stays with its line, when it still fits.
 * All of them go away only when the separator changes.
 * After the yes, a draft can only be opened again (`openLeftOut`), so this and `chooseCard` answer `changedMeanwhile`.
 */
export const setColumns = writing({
  name: "imports.setColumns",
  input: z.strictObject({
    draftId: ImportDraftId,
    separator: ImportSeparator,
    /** Whether the first line has the names of the columns. Null recognises it again, as after a change of the separator. */
    header: z.boolean().nullable(),
    /** The field of each column, in order. Null recognises them again, as after a change of the separator. */
    fields: z.array(ImportField.nullable()).min(1).max(MAX_COLUMNS).nullable(),
    day: PastDay,
    kind: ArrivalKind,
  }),
  output: ImportDraft,
  errors: { notFound, changedMeanwhile, futureDate, tooManyRows, tooManyColumns },
});

/** The rows of the draft with their cards, in the order of the file. */
export const rows = reading({
  name: "imports.rows",
  live: true,
  input: z.strictObject({
    draftId: ImportDraftId,
    /** "choose" has also the rows already chosen, so a choice can be seen and changed. "leftOut" is everything that is not ready, for the summary. */
    show: z.enum(["all", ...ImportState.options, "leftOut"]).default("all"),
    page: PageNumber,
  }),
  output: pageOf(ImportRow),
  errors: { notFound },
});

/** Says which card a row is. Null takes the choice back. */
export const chooseCard = writing({
  name: "imports.chooseCard",
  redraws: false,
  input: z.strictObject({
    draftId: ImportDraftId,
    line: z.int().min(1).max(10_000_000),
    /** One of the cards that the row offers. */
    printingId: PrintingId.nullable(),
  }),
  output: z.strictObject({ row: ImportRow, counts: ImportCounts, turn: ImportTurn }),
  errors: { notFound, changedMeanwhile },
});

/** Brings the ready rows in the binder, all or none, as one import. The others stay in the draft, and the undo takes the whole import back. */
export const confirm = writing({
  name: "imports.confirm",
  undo: true,
  input: z.strictObject({
    draftId: ImportDraftId,
    /** The one of the draft on the screen. With another one nothing is imported, and the answer is `changedMeanwhile`. */
    turn: ImportTurn,
  }),
  output: z.strictObject({ importId: ImportId, rows: z.int().min(1), copies: z.int().min(1) }),
  errors: { notFound, changedMeanwhile },
});

/** After the yes, starts again with only the rows that were left out, so they can be corrected in the box. The columns, the day, the kind and the order of day and month stay the same. */
export const openLeftOut = writing({
  name: "imports.openLeftOut",
  input: z.strictObject({ draftId: ImportDraftId }),
  output: z.strictObject({}),
  errors: { notFound, changedMeanwhile },
});

/** Throws the draft away. What was already imported stays in the binder. */
export const discard = writing({
  name: "imports.discard",
  input: z.strictObject({ draftId: ImportDraftId }),
  output: z.strictObject({}),
  errors: { notFound },
});
