// The draft as the page shows it: columns, counts, summary, and the rows in pages (WU-52, step 6).
import "server-only";
import type { z } from "zod";
import { ImportField, type ImportCounts, type ImportDone, type ImportDraft, type ImportRow, type rows } from "@/contracts/imports.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName } from "../sql/name.ts";
import { amount, money, priceOf, total } from "../sql/price.ts";
import { codeFor, ofCopy, printingBrief } from "../sql/printing.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { canFind } from "./columns.ts";
import { columnsOf } from "./read.ts";
import type { Draft } from "./saved.ts";
import type { Raw } from "./values.ts";

type Counts = z.input<typeof ImportCounts>;
type Row = z.input<typeof ImportRow>;

// ---------- the draft ----------

/** Every row is in one of the four states. */
export async function countsOf(q: Reader, { userId }: Subject, draftId: string): Promise<Counts> {
  const { rows: [counts] } = await sql<Counts>`
    SELECT count(*)::int AS rows, count(*) FILTER (WHERE r.state = 'ready')::int AS ready, coalesce(sum(r.quantity) FILTER (WHERE r.state = 'ready'), 0)::int AS copies,
           count(*) FILTER (WHERE r.state = 'choose')::int AS choose, count(*) FILTER (WHERE r.state = 'missing')::int AS missing, count(*) FILTER (WHERE r.state = 'bad')::int AS bad,
           count(*) FILTER (WHERE r.state = 'ready' AND h.quantity >= r.quantity)::int AS "alreadyThere"
      FROM portfolio.import_draft_row r
      LEFT JOIN portfolio.holding h ON h.user_id = ${userId} AND h.variant_id = r.variant_id AND h.lang_code = r.lang_code AND h.condition_code = r.condition_code AND h.grading_company IS NULL
     WHERE r.import_draft_id = ${draftId}`.execute(q);
  return counts!;
}

async function summaryOf(q: Reader, owner: Subject, viewer: Looks, { draftId, importId }: Draft): Promise<z.input<typeof ImportDone> | null> {
  if (importId === null) return null;
  const { rows: [done] } = await sql<Omit<z.input<typeof ImportDone>, "importId">>`
    SELECT count(*) FILTER (WHERE r.ready)::int AS rows, coalesce(sum(r.quantity) FILTER (WHERE r.ready), 0)::int AS copies, count(*) FILTER (WHERE r.ready AND r.doubt IS NOT NULL)::int AS chosen,
           count(*) FILTER (WHERE NOT r.ready)::int AS "leftOut", ${total(viewer, sql`CASE WHEN r.ready THEN r.quantity ELSE 0 END`, sql`price.eur`)} AS value
      FROM (SELECT *, state = 'ready' AS ready FROM portfolio.import_draft_row WHERE import_draft_id = ${draftId}) r
      LEFT JOIN LATERAL ${priceOf(owner, sql`r.variant_id`, sql`r.lang_code`, sql`r.condition_code`)} price ON r.ready`.execute(q);
  return { importId, ...done! };
}

export async function shownDraft(q: Reader, owner: Subject, viewer: Looks, draft: Draft): Promise<z.input<typeof ImportDraft>> {
  const { draftId, turn, fileName, separator, header, fields, content, day, kind, currency } = draft;
  return {
    draftId, turn, fileName, separator, header, day, kind, currency, columns: columnsOf(content, draft),
    counts: canFind(fields) ? await countsOf(q, owner, draftId) : null, done: await summaryOf(q, owner, viewer, draft),
  };
}

// ---------- its rows ----------

const SHOWN = {
  all: sql`true`,
  ready: sql`r.state = 'ready'`,
  choose: sql`r.doubt IS NOT NULL`, // also the ones already chosen, so a choice can be seen and changed
  missing: sql`r.state = 'missing'`,
  bad: sql`r.state = 'bad'`,
  leftOut: sql`r.state <> 'ready'`,
} as const;

/** The cards to choose from, each one with the price of its first version. */
const offered = (owner: Subject, viewer: Looks) => sql`(
  SELECT coalesce(jsonb_agg(jsonb_build_object('printingId', o.printing_id::text, 'name', ${cardName(viewer, "oc")}, 'code', ${codeFor("o", "os", "og", [sql`${viewer.language}`])},
           'rarity', (SELECT rarity.name FROM catalog.rarity WHERE rarity.rarity_id = o.rarity_id AND rarity.code <> 'unknown'), 'price', ${amount(viewer, sql`price.eur`)}) ORDER BY a.at), '[]')
    FROM unnest(r.candidates) WITH ORDINALITY a (id, at) JOIN catalog.printing o ON o.printing_id = a.id JOIN catalog.card oc USING (card_id)
    JOIN catalog.card_set os ON os.set_id = o.set_id JOIN catalog.game og ON og.game_id = o.game_id
    LEFT JOIN LATERAL (SELECT x.variant_id FROM catalog.printing_variant x WHERE x.printing_id = o.printing_id ORDER BY ${versionOrder("x")} LIMIT 1) first ON true
    LEFT JOIN LATERAL ${priceOf(owner, sql`first.variant_id`)} price ON true)`;

/** `which` has the lines, already in order. A card that the catalogue does not have any more is null. */
async function rowsWith(q: Reader, owner: Subject, viewer: Looks, draftId: string, which: number[]): Promise<Row[]> {
  const { rows } = await sql<Omit<Row, "cells"> & { raw: Raw }>`
    SELECT r.line, r.state, r.raw, r.found_by AS "foundBy", CASE WHEN p.printing_id IS NOT NULL THEN ${printingBrief(viewer, "p", ofCopy(sql`r.lang_code`))} END AS printing,
           CASE WHEN v.variant_id IS NOT NULL THEN ${versionBrief("v")} END AS version,
           (SELECT coalesce(jsonb_agg(${versionBrief("one")} ORDER BY ${versionOrder("one")}), '[]') FROM catalog.printing_variant one WHERE one.printing_id = r.printing_id) AS versions,
           r.quantity, r.lang_code AS lang, r.condition_code AS condition, CASE WHEN r.unit_price IS NOT NULL THEN ${money(sql`r.unit_price`, sql`r.currency`)} END AS paid,
           r.occurred_on AS day, r.kind, r.problems,
           CASE WHEN r.doubt IS NOT NULL THEN jsonb_build_object('reason', r.doubt, 'cards', ${offered(owner, viewer)}, 'others', r.fitting - cardinality(r.candidates)) END AS doubt
      FROM portfolio.import_draft_row r LEFT JOIN catalog.printing p ON p.printing_id = r.printing_id LEFT JOIN catalog.printing_variant v ON v.variant_id = r.variant_id
     WHERE r.import_draft_id = ${draftId} AND r.line = ANY (${which}::int[]) ORDER BY r.line`.execute(q);
  return rows.map(({ raw, ...row }) => ({ ...row, cells: ImportField.options.flatMap((field) => (raw[field] === undefined ? [] : [{ field, text: raw[field] }])) }));
}

export async function shownRow(q: Reader, owner: Subject, viewer: Looks, draftId: string, line: number): Promise<Row> {
  return (await rowsWith(q, owner, viewer, draftId, [line]))[0]!;
}

/** Null when the person has no such draft. */
export async function pageOfRows(q: Reader, owner: Subject, viewer: Looks, { draftId, show, page }: z.output<typeof rows.input>) {
  const { rows: [found] } = await sql<{ total: number; lines: number[] }>`
    SELECT count(r.line) FILTER (WHERE ${SHOWN[show]})::int AS total,
           ARRAY(SELECT r.line FROM portfolio.import_draft_row r WHERE r.import_draft_id = d.import_draft_id AND ${SHOWN[show]} ORDER BY r.line LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}) AS lines
      FROM portfolio.import_draft d LEFT JOIN portfolio.import_draft_row r USING (import_draft_id)
     WHERE d.import_draft_id = ${draftId} AND d.user_id = ${owner.userId} GROUP BY d.import_draft_id`.execute(q);
  if (!found) return null;
  const { total: all, lines } = found;
  return { items: await rowsWith(q, owner, viewer, draftId, lines), page, pages: Math.max(1, Math.ceil(all / PAGE_SIZE)), total: all };
}
