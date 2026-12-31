// The owned cards for a spreadsheet (WU-52, step 11). The import reads the same file back: its titles are in imports/columns.ts.
import "server-only";
import type { z } from "zod";
import type { Version } from "@/contracts/cards-in-common.ts";
import type { CardLanguage, Condition, Game } from "@/contracts/values.ts";
import { TEXTS, textsIn } from "@/i18n/texts.ts";
import { detailWords } from "@/lib/version-words.ts";
import { nothingPaid, paidAfter, steps, type Step } from "../copies/paid.ts";
import { sql, type Reader } from "../db.ts";
import { toLine } from "../imports/text.ts";
import type { Looks } from "../session.ts";
import { setName } from "../sql/name.ts";
import { amount, priceOf } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { download, inParts, type Asked } from "./download.ts";

/** A kind of owned copy. */
type Kind = Pick<z.output<typeof Version>, "finish" | "edition" | "detail" | "size"> & {
  game: z.output<typeof Game>;
  setCode: string | null;
  set: string;
  number: string;
  name: string;
  nameIt: string | null;
  rarity: string | null;
  lang: z.output<typeof CardLanguage>;
  condition: z.output<typeof Condition>;
  quantity: number;
  allocated: number;
  price: string | null;
  steps: Step[];
  added: string;
  collections: { name: string; copies: number }[];
  place: string | null;
  placeNote: string | null;
};

/** Number and rarity are the ones of the catalogue, also "277-old35" and "unknown", so a withdrawn card comes back as the same one. */
const kindsOf = (owner: Subject, viewer: Looks) => sql<Kind>`
  SELECT g.code AS game, upper(s.code) AS "setCode", ${setName(viewer, "s")} ->> 'text' AS set, p.collector_number AS number, c.name,
         (SELECT local.name FROM catalog.card_i18n local WHERE local.card_id = c.card_id AND local.lang_code = 'it') AS "nameIt", r.name AS rarity,
         v.finish, v.edition, v.detail, v.size, h.lang_code AS lang, h.condition_code AS condition, h.quantity, h.allocated, ${amount(viewer, sql`price.eur`)} AS price,
         ${steps(viewer, sql`h.holding_id`)} AS steps, (SELECT min(occurred_on) FROM portfolio.movement WHERE holding_id = h.holding_id AND delta > 0) AS added,
         (SELECT coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'copies', i.quantity) ORDER BY o.name, o.collection_id), '[]')
            FROM portfolio.collection_item i JOIN portfolio.collection o USING (collection_id) WHERE i.holding_id = h.holding_id) AS collections,
         (SELECT place.name FROM portfolio.place WHERE place.place_id = h.place_id) AS place, h.place_note AS "placeNote"
    FROM portfolio.holding h JOIN catalog.printing_variant v ON v.variant_id = h.variant_id JOIN catalog.printing p ON p.printing_id = v.printing_id JOIN catalog.card c ON c.card_id = p.card_id
    JOIN catalog.card_set s ON s.set_id = p.set_id JOIN catalog.game g ON g.game_id = p.game_id LEFT JOIN catalog.rarity r ON r.rarity_id = p.rarity_id
    LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} price ON true
   WHERE h.user_id = ${owner.userId} AND h.quantity > 0
   ORDER BY p.game_id, s.released_on DESC NULLS LAST, p.set_id, p.collector_number COLLATE catalog.by_number, v.variant_id, h.holding_id`;

/** What one row says that the other one of the same kind does not. */
type Part = { quantity: number; paid: string | null; free: number; collections: Kind["collections"] };

/**
 * Two rows when only some copies have a price: with one, two copies bought at 10.00 and three from a pack would come back as five that had cost 50.00.
 * The first row has the collections and counts the copies inside them as far as it has some. The other copies of both are the free ones.
 */
function partsOf({ quantity, allocated, steps: movements, collections }: Kind): Part[] {
  const { copies, cost } = movements.reduce(paidAfter, nothingPaid);
  if (copies === 0) return [{ quantity, paid: null, free: quantity - allocated, collections }];
  const paid = (cost / copies).toFixed(2);
  const inside = Math.min(copies, allocated);
  const priced = { quantity: copies, paid, free: copies - inside, collections };
  return copies === quantity ? [priced] : [priced, { quantity: quantity - copies, paid: null, free: quantity - copies - (allocated - inside), collections: [] }];
}

/** A text that starts like a formula would be run by the spreadsheet. The quote mark makes it plain text, and the import takes it away. */
const plainText = (text: string) => (/^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text);

type Column = keyof typeof TEXTS.en.exportFile.columns;

/** The functions that write a line. In Italian the spreadsheets expect semicolons, and commas in the decimals. */
function linesIn({ language, currency }: Looks) {
  const { game, finish, edition } = TEXTS[language].common;
  const italian = language === "it";
  const money = (value: string | null) => (italian ? value?.replace(".", ",") : value) ?? "";
  const cells = (kind: Kind, part: Part): Record<Column, string> => ({
    game: game[kind.game],
    setCode: plainText(kind.setCode ?? ""),
    set: plainText(kind.set),
    number: plainText(kind.number),
    name: plainText(kind.name),
    nameIt: plainText(kind.nameIt ?? ""),
    rarity: plainText(kind.rarity ?? ""),
    finish: finish[kind.finish],
    edition: kind.edition === "none" ? "" : edition[kind.edition],
    detail: plainText([...detailWords(kind.detail, language), ...(kind.size === "jumbo" ? ["jumbo"] : [])].join(" ")),
    language: kind.lang.toUpperCase(),
    condition: kind.condition,
    quantity: String(part.quantity),
    free: String(part.free),
    price: money(kind.price),
    paid: money(part.paid),
    added: kind.added,
    collections: plainText(part.collections.map(({ name, copies }) => `${name} (${copies})`).join(" + ")),
    // The copies in a collection are where the collection is
    place: part.free > 0 ? plainText(kind.place ?? "") : "",
    placeNote: part.free > 0 ? plainText(kind.placeNote ?? "") : "",
  });
  const line = (of: (column: Column) => string) => toLine((Object.keys(TEXTS.en.exportFile.columns) as Column[]).map(of), italian ? ";" : ",");
  const t = textsIn(language, "exportFile.columns");
  return { titles: () => line((column) => t(column, { currency })), row: (kind: Kind) => partsOf(kind).map((part) => cells(kind, part)).map((row) => line((column) => row[column])).join("") };
}

export const cardsFile = (owner: Subject, viewer: Looks, asked: Asked) =>
  download(owner, asked, { type: "text/csv", ending: "csv" }, async function* (q: Reader) {
    const { titles, row } = linesIn(viewer);
    let start = `\uFEFF${titles()}`; // the mark of UTF-8, for Excel
    for await (const kinds of inParts(q, kindsOf(owner, viewer))) {
      yield start + kinds.map(row).join("");
      start = "";
    }
  });
