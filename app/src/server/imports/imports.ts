import "server-only";
import * as contracts from "@/contracts/imports.ts";
import { db, sql, type Trx } from "../db.ts";
import { fillPictures } from "../images/fill.ts";
import { defineFile, defineReading, defineWriting, withLock } from "../operation.ts";
import type { Viewer } from "../session.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import { fieldsOf, isHeader } from "./columns.ts";
import { bringIn, doubtfulRows, measureCopies, takeOut } from "./confirm.ts";
import { correctedReading, firstLine, fittedTo, movedChoices, orderFor, recognised, rowsFrom, tableOf, withChoice, type Choices, type DraftRow, type Reading } from "./read.ts";
import { changeDraft, choicesOf, draftOf, isAsBefore, newDraft, TOUCHED, type Draft, type Kept } from "./saved.ts";
import { countsOf, pageOfRows, shownDraft, shownRow } from "./shown.ts";
import { textOf, toLine } from "./text.ts";
import type { Problem, Raw } from "./values.ts";

type Refuse = (code: "tooManyRows" | "tooManyColumns", details: { limit: number }) => never;
const tableFrom = (content: string, reading: Reading, refuse: Refuse) => {
  const table = tableOf(content, reading);
  return "refused" in table ? refuse(table.refused, { limit: table.limit }) : table;
};

/** A draft after its rows were read again, ready to be saved. Nothing is locked meanwhile, so `turn` is checked at the end. */
async function readAgain(viewer: Viewer, kept: Kept, choices: Choices, refuse: Refuse): Promise<{ kept: Kept; rows: DraftRow[] }> {
  const table = tableFrom(kept.content, kept, refuse);
  const reading = fittedTo(kept, table);
  const { rows, monthFirst } = await rowsFrom(viewer, kept.content, reading, table, kept, choices);
  return { kept: { ...kept, ...reading, monthFirst }, rows };
}

/** The draft that somebody corrects. A closed one can only be opened again. */
async function openDraft(viewer: Viewer, draftId: string, refuse: (code: "notFound" | "changedMeanwhile") => never): Promise<Draft> {
  const draft = (await draftOf(db, viewer, draftId)) ?? refuse("notFound");
  return draft.importId === null ? draft : refuse("changedMeanwhile");
}
async function stillSame(trx: Trx, viewer: Viewer, draft: Draft, refuse: (code: "changedMeanwhile") => never) {
  if (!(await isAsBefore(trx, viewer, draft))) refuse("changedMeanwhile");
}

// ---------- the file ----------

export const upload = defineFile(contracts.upload, async ({ viewer, subject, refuse, body }, { fileName, corrects }) => {
  const old = corrects === null ? null : await openDraft(viewer, corrects, refuse);
  const content = textOf(await body()) ?? refuse("notText");
  if (!/[^\s;,]/.test(content)) refuse("emptyFile"); // a spreadsheet without cells is a text of only separators

  const fresh = async () => {
    const usual = { fileName, content, monthFirst: null, day: viewer.today, kind: "purchase", currency: viewer.currency } as const;
    const { kept, rows } = await readAgain(viewer, { ...usual, ...recognised(content) }, new Map(), refuse);
    return withLock(contracts.upload.name, viewer, (trx) => newDraft(trx, viewer, kept, rows));
  };
  const corrected = async (draft: Draft) => {
    const reading = correctedReading(draft, draft.content, content);
    const choices = movedChoices(tableFrom(draft.content, draft, refuse).rows, await choicesOf(db, draft.draftId), tableFrom(content, reading, refuse).rows);
    const { kept, rows } = await readAgain(viewer, { ...draft, ...reading, fileName, content, monthFirst: orderFor(draft, reading) }, choices, refuse);
    return withLock(contracts.upload.name, viewer, async (trx) => {
      await stillSame(trx, viewer, draft, refuse);
      await changeDraft(trx, draft.draftId, kept, rows);
      return draft.draftId;
    });
  };
  const draftId = old ? await corrected(old) : await fresh();
  // Another window can have thrown it away already
  return shownDraft(db, subject, viewer, (await draftOf(db, viewer, draftId)) ?? refuse("changedMeanwhile"));
});

// ---------- what there is ----------

export const draft = defineReading(contracts.draft, async ({ subject, viewer }) => {
  const found = await draftOf(db, subject);
  return { draft: found && (await shownDraft(db, subject, viewer, found)) };
});

export const text = defineFile(contracts.text, async ({ subject, refuse }, { draftId }) => {
  const { content } = (await draftOf(db, subject, draftId)) ?? refuse("notFound");
  return new Response(content, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
});

export const rows = defineReading(contracts.rows, async ({ subject, viewer, refuse }, input) => (await pageOfRows(db, subject, viewer, input)) ?? refuse("notFound"));

// ---------- the corrections ----------

type Again = { old: Draft } & Awaited<ReturnType<typeof readAgain>>;

export const setColumns = defineWriting<typeof contracts.setColumns, never, Again>(
  contracts.setColumns,
  async ({ viewer, subject, trx, ready: { old, kept, rows }, refuse }) => {
    await stillSame(trx, viewer, old, refuse);
    await changeDraft(trx, old.draftId, kept, rows);
    return { data: await shownDraft(trx, subject, viewer, (await draftOf(trx, viewer, old.draftId))!) };
  },
  {
    // The cards are looked for without the lock, so nobody waits for it
    prepare: async ({ viewer, refuse }, { draftId, separator, header, fields, day, kind }) => {
      if (day > viewer.today) refuse("futureDate");
      const old = await openDraft(viewer, draftId, refuse);
      const first = firstLine(old.content, separator);
      const hasTitles = header ?? isHeader(first);
      const reading: Reading = { separator, header: hasTitles, fields: fields ?? (hasTitles ? fieldsOf(first) : []) };
      const choices: Choices = separator === old.separator ? await choicesOf(db, draftId) : new Map();
      return { old, ...(await readAgain(viewer, { ...old, ...reading, day, kind, monthFirst: orderFor(old, reading) }, choices, refuse)) };
    },
  },
);

export const chooseCard = defineWriting(contracts.chooseCard, async ({ viewer, subject, trx, refuse }, { draftId, line, printingId }) => {
  const { rows: [row] } = await sql<{ closed: boolean; raw: Raw | null; problems: Problem[]; offered: boolean }>`
    SELECT EXISTS (SELECT 1 FROM portfolio.import_batch b WHERE b.import_batch_id = d.import_batch_id) AS closed, r.raw, r.problems,
           r.doubt IS NOT NULL AND (${printingId}::bigint IS NULL OR ${printingId} = ANY (r.candidates)) AS offered
      FROM portfolio.import_draft d LEFT JOIN portfolio.import_draft_row r ON r.import_draft_id = d.import_draft_id AND r.line = ${line}
     WHERE d.import_draft_id = ${draftId} AND d.user_id = ${viewer.userId}`.execute(trx);
  if (!row) return refuse("notFound");
  const { rows: [card] } = await sql<{ versions: Parameters<typeof withChoice>[0] }>`
    SELECT jsonb_agg(${versionBrief("v")} ORDER BY ${versionOrder("v")}) AS versions FROM catalog.printing_variant v WHERE v.printing_id = ${printingId}`.execute(trx);
  if (row.closed || row.raw === null || !row.offered || (printingId !== null && !card!.versions)) return refuse("changedMeanwhile");
  const { variant_id, problems, state } = withChoice(card!.versions, row.raw, row.problems);
  await sql`
    UPDATE portfolio.import_draft_row SET printing_id = ${printingId}, variant_id = ${variant_id}, problems = ${JSON.stringify(problems)}::jsonb, state = ${state}
     WHERE import_draft_id = ${draftId} AND line = ${line}`.execute(trx);
  const { turn } = await trx.updateTable("portfolio.import_draft").set(TOUCHED).where("import_draft_id", "=", draftId).returning("turn").executeTakeFirstOrThrow();
  return { data: { row: await shownRow(trx, subject, viewer, draftId, line), counts: await countsOf(trx, subject, draftId), turn } };
});

// ---------- the yes ----------

type Checked = {
  draft: Draft | null;
  /** The rows of a withdrawn card that stay ready, because no other card fits: a person can own one that the source does not list any more. */
  withdrawn: ReadonlyMap<number, string>;
};

export const confirm = defineWriting<typeof contracts.confirm, { importId: string }, Checked>(
  contracts.confirm,
  async ({ viewer, trx, after, ready: { draft, withdrawn }, refuse }, { turn }) => {
    await sql`SET LOCAL statement_timeout = '60s'`.execute(trx);
    if (!draft) return refuse("notFound");
    if (draft.importId !== null || draft.turn !== turn) refuse("changedMeanwhile");
    await stillSame(trx, viewer, draft, refuse);
    for (const [line, variantId] of await doubtfulRows(trx, draft.draftId)) if (withdrawn.get(line) !== variantId) refuse("changedMeanwhile");
    const { importId, ...done } = (await bringIn(trx, viewer, draft)) ?? refuse("changedMeanwhile");
    // Otherwise PostgreSQL believes for some minutes that the person has the cards of before, and some lists are ten times slower
    after(() => measureCopies(db));
    after(async () => fillPictures());
    return { data: { importId, ...done }, before: { importId } };
  },
  {
    // What it saves stays also when the yes is refused, so it is done before the transaction: otherwise the next yes would be refused too.
    // The other refusals wait for the transaction, because the same yes sent twice gets the answer of the first one.
    prepare: async ({ viewer, refuse }, { draftId, turn }) => {
      const draft = await draftOf(db, viewer, draftId);
      const withdrawn = draft?.importId === null && draft.turn === turn ? await doubtfulRows(db, draftId) : new Map<number, string>();
      if (!draft || withdrawn.size === 0) return { draft, withdrawn };
      const again = await readAgain(viewer, draft, await choicesOf(db, draftId), () => refuse("changedMeanwhile"));
      const ready = new Map(again.rows.filter(({ state }) => state === "ready").map(({ line, variant_id }) => [line, variant_id]));
      if ([...withdrawn].every(([line, variantId]) => ready.get(line) === variantId)) return { draft, withdrawn };
      await withLock(contracts.confirm.name, viewer, async (trx) => {
        await stillSame(trx, viewer, draft, refuse);
        await changeDraft(trx, draftId, again.kept, again.rows);
      });
      return refuse("changedMeanwhile");
    },
    explain: { holding_variant_id_fkey: ({ refuse }) => refuse("changedMeanwhile") }, // the version has gone a moment ago
    undo: async ({ viewer, trx, before: { importId }, refuse }) => {
      const why = await takeOut(trx, viewer, importId);
      if (why) refuse("undoRefused", why);
    },
  },
);

// ---------- the end ----------

export const openLeftOut = defineWriting<typeof contracts.openLeftOut, never, Again>(
  contracts.openLeftOut,
  async ({ viewer, trx, ready: { old, kept, rows }, refuse }) => {
    await stillSame(trx, viewer, old, refuse);
    await changeDraft(trx, old.draftId, kept, rows);
    return { data: {} };
  },
  {
    prepare: async ({ viewer, refuse }, { draftId }) => {
      const old = (await draftOf(db, viewer, draftId)) ?? refuse("notFound");
      if (old.importId === null) refuse("changedMeanwhile");
      const { rows: left } = await sql<{ line: number }>`SELECT line FROM portfolio.import_draft_row WHERE import_draft_id = ${draftId} AND state <> 'ready'`.execute(db);
      if (left.length === 0) refuse("changedMeanwhile");
      const lines = new Set(left.map(({ line }) => line));
      const all = tableOf(old.content, old);
      const cells = "refused" in all ? [] : all.rows.filter(({ line }) => lines.has(line)).map((row) => row.cells);
      const content = [...(old.header ? [firstLine(old.content, old.separator)] : []), ...cells].map((row) => toLine(row, old.separator)).join("");
      return { old, ...(await readAgain(viewer, { ...old, content }, new Map(), () => refuse("changedMeanwhile"))) };
    },
  },
);

export const discard = defineWriting(contracts.discard, async ({ viewer, trx, refuse }, { draftId }) => {
  const { numAffectedRows } = await sql`DELETE FROM portfolio.import_draft WHERE import_draft_id = ${draftId} AND user_id = ${viewer.userId}`.execute(trx);
  if (!numAffectedRows) refuse("notFound");
  return { data: {} };
});
