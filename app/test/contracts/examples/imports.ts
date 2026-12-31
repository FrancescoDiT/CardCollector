import type { z } from "zod";
import type * as imports from "../../../src/contracts/imports.ts";
import type { Examples } from "./example.ts";
import { firstEdition, magician, unlimited } from "./things.ts";

const counts: z.input<typeof imports.ImportCounts> = { rows: 13, ready: 7, copies: 12, choose: 2, missing: 1, bad: 3, alreadyThere: 0 };

const draft: z.input<typeof imports.ImportDraft> = {
  draftId: "31",
  turn: 4,
  fileName: "my cards.csv",
  separator: ";",
  header: true,
  columns: [
    { title: "codice", field: "code", values: ["LDD-I005", "MEW 199", "MEW 25"] },
    { title: "nome", field: "name", values: ["Mago Nero", "Charizard-ex", "Pikachu"] },
    { title: "quantità", field: "quantity", values: ["1", "1", "4"] },
    { title: "note mie", field: null, values: ["comprata a Lucca"] },
  ],
  day: "2026-12-24",
  kind: "purchase",
  currency: "EUR",
  counts,
  done: null,
};

const summary: z.input<typeof imports.ImportDone> = {
  importId: "12",
  rows: 7,
  copies: 12,
  chosen: 1,
  leftOut: 6,
  value: { value: "684.20", priced: 9, unpriced: 3 },
};

/** A code shared by two rarities, where the person has already chosen one. */
const chosen: z.input<typeof imports.ImportRow> = {
  line: 8,
  state: "ready",
  cells: [
    { field: "code", text: "LDD-I005" },
    { field: "name", text: "Mago Nero" },
    { field: "price", text: "12,00" },
    { field: "date", text: "01/06/2026" },
  ],
  foundBy: "code",
  printing: magician,
  version: { ...unlimited, variantId: "71441" },
  versions: [
    { ...unlimited, variantId: "71441" },
    { ...firstEdition, variantId: "71440" },
  ],
  quantity: 1,
  lang: "it",
  condition: "EX",
  paid: { amount: "12.00", currency: "EUR" },
  day: "2026-06-01",
  kind: "purchase",
  problems: [],
  doubt: {
    reason: "many",
    cards: [
      { printingId: "40217", name: { text: "Mago Nero", lang: "it" }, code: "LDD-I005", rarity: "Ultra Rare", price: "95.40" },
      { printingId: "40218", name: { text: "Mago Nero", lang: "it" }, code: "LDD-I005", rarity: "Secret Rare", price: null },
    ],
    others: 0,
  },
};

/** The card is known, but one cell cannot be read. */
const wrong: z.input<typeof imports.ImportRow> = {
  line: 11,
  state: "bad",
  cells: [
    { field: "code", text: "DLR 1" },
    { field: "name", text: "Heracross" },
    { field: "quantity", text: "due" },
  ],
  foundBy: "code",
  printing: {
    printingId: "120044",
    cardId: "71002",
    game: "pokemon",
    name: { text: "Heracross", lang: "it" },
    set: { setId: "912", game: "pokemon", code: "DLR", name: { text: "Dominio Delta", lang: "it" }, releasedOn: "2026-11-06", symbol: true },
    number: "001",
    code: "DLR 001",
    rarity: { code: "common", name: "Common", tier: 1 },
    picture: null,
  },
  version: { variantId: "255101", finish: "normal", edition: "none", detail: "", size: "standard" },
  versions: [
    { variantId: "255101", finish: "normal", edition: "none", detail: "", size: "standard" },
    { variantId: "255102", finish: "reverse", edition: "none", detail: "", size: "standard" },
  ],
  quantity: 1,
  lang: "it",
  condition: "NM",
  paid: null,
  day: "2026-12-24",
  kind: "purchase",
  problems: [{ field: "quantity", problem: "quantity" }],
  doubt: null,
};

/** The file names a card that the catalogue does not have. */
const missing: z.input<typeof imports.ImportRow> = {
  line: 9,
  state: "missing",
  cells: [{ field: "code", text: "LOB-999" }],
  foundBy: null,
  printing: null,
  version: null,
  versions: [],
  quantity: 1,
  lang: "it",
  condition: "NM",
  paid: null,
  day: "2026-12-24",
  kind: "purchase",
  problems: [],
  doubt: null,
};

export const examples: Examples<typeof imports> = {
  upload: {
    input: { fileName: "my cards.csv" },
    output: draft,
    refusals: { fileTooLarge: { maxBytes: 5000000 }, tooManyRows: { limit: 20000 }, tooManyColumns: { limit: 60 } },
  },
  draft: { input: {}, output: { draft: { ...draft, done: summary } } },
  text: { input: { draftId: "31" }, output: null },
  setColumns: {
    input: { draftId: "31", separator: ";", header: true, fields: ["code", "name", "quantity", null], day: "2026-12-24", kind: "purchase" },
    output: draft,
    refusals: { tooManyRows: { limit: 20000 }, tooManyColumns: { limit: 60 } },
  },
  rows: { input: { draftId: "31", show: "all" }, output: { items: [chosen, missing, wrong], page: 1, pages: 1, total: 3 } },
  chooseCard: { input: { draftId: "31", line: 8, printingId: "40217" }, output: { row: chosen, counts, turn: 5 } },
  confirm: { input: { draftId: "31", turn: 5 }, output: { importId: "12", rows: 7, copies: 12 } },
  openLeftOut: { input: { draftId: "31" }, output: {} },
  discard: { input: { draftId: "31" }, output: {} },
};
