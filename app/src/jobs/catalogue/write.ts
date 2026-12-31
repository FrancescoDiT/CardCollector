// The rows that the three catalogues have in common. Every statement writes only what is new or has changed, so a second reading of the same answers writes nothing.
import { sql, type Trx } from "@/server/db.ts";
import type { Game } from "../prices/files.ts";
import { gameId, inParts, rowsOf, sourceId } from "../sql.ts";

/** What the sources write of each table. A source that has nothing for a column leaves it empty. */
const TABLES = {
  card_set: {
    id: "set_id",
    columns: {
      slug: "text", code: "text", name: "text", set_type: "text", series_name: "text", released_on: "date", card_count: "integer", card_count_official: "integer", icon_url: "text", logo_url: "text",
    },
  },
  card: { id: "card_id", columns: { name: "text", type_line: "text", attributes: "jsonb" } },
  printing: {
    id: "printing_id",
    columns: { card_id: "bigint", set_id: "bigint", rarity_id: "integer", collector_number: "text", artist: "text", released_on: "date", retired_on: "date" },
  },
} as const;
type Table = keyof typeof TABLES;
/** `id` is the saved row of which these are the values now. Without it the row is new. */
type Row<Of extends Table> = { id: string | null | undefined } & { [Column in keyof (typeof TABLES)[Of]["columns"]]?: unknown };
/** `ids` are in the order of the rows. */
type Written = { ids: string[]; added: number; changed: number };

/** `updated_at` moves only with a value: of a set it says to the calendars that a release has changed (04, import rule 11). */
export async function save<Of extends Table>(trx: Trx, table: Of, game: Game, rows: readonly Row<Of>[]): Promise<Written> {
  const { id, columns } = TABLES[table];
  const key = sql.raw(id);
  const all = (from: string) => sql.raw(Object.keys(columns).map((name) => from + name).join(", "));
  const types = Object.entries({ at: "integer", id: "bigint", ...columns }).map(([name, type]) => `${name} ${type}`).join(", ");
  const ids = rows.map((row) => row.id);
  let added = 0;
  let changed = 0;
  for (const part of inParts(rows.map((row, at) => ({ ...row, at })))) {
    const { rows: written } = await sql<{ action: "INSERT" | "UPDATE"; at: number; id: string }>`
      MERGE INTO ${sql.table(`catalog.${table}`)} s USING ${rowsOf(part, types)} ON s.${key} = n.id
      WHEN MATCHED AND (${all("s.")}) IS DISTINCT FROM (${all("n.")}) THEN UPDATE SET (${all("")}, updated_at) = ROW (${all("n.")}, now())
      WHEN NOT MATCHED THEN INSERT (game_id, ${all("")}) VALUES (${gameId(game)}, ${all("n.")})
      RETURNING merge_action() AS action, n.at, s.${key}::text AS id`.execute(trx);
    for (const one of written) {
      ids[one.at] = one.id;
      if (one.action === "INSERT") added++;
      else changed++;
    }
  }
  return { ids: ids as string[], added, changed };
}

/** The names that a source has for our rows. One that was of another row moves. */
export async function writeRefs(trx: Trx, what: "card" | "printing" | "set", source: string, refs: readonly { id: string; to: string }[]): Promise<void> {
  const to = sql.raw(`${what}_id`);
  for (const part of inParts(refs)) {
    await sql`
      MERGE INTO ${sql.table(`catalog.${what}_ref`)} r USING ${rowsOf(part, `id text, "to" bigint`)} ON r.source_id = ${sourceId(source)} AND r.external_id = n.id
      WHEN MATCHED AND r.${to} <> n.to THEN UPDATE SET ${to} = n.to
      WHEN NOT MATCHED THEN INSERT (source_id, external_id, ${to}) VALUES (${sourceId(source)}, n.id, n.to)`.execute(trx);
  }
}

/** Saves the rarities that are new. `ids` has all those of the game, by code. */
export async function writeRarities(trx: Trx, game: Game, codes: Iterable<string>, nameOf = (code: string) => code): Promise<{ ids: ReadonlyMap<string, number>; added: string[] }> {
  const read = async () =>
    new Map((await sql<{ code: string; id: number }>`SELECT code, rarity_id AS id FROM catalog.rarity WHERE game_id = ${gameId(game)}`.execute(trx)).rows.map(({ code, id }) => [code, id]));
  const known = await read();
  const added = [...new Set(codes)].filter((code) => !known.has(code));
  if (added.length === 0) return { ids: known, added };
  await sql`INSERT INTO catalog.rarity (game_id, code, name) SELECT ${gameId(game)}, n.code, n.name FROM ${rowsOf(added.map((code) => ({ code, name: nameOf(code) })), "code text, name text")}`.execute(trx);
  return { ids: await read(), added };
}

/** An Italian value that the source does not give any more stays (04, import rule 2). */
const kept = (column: string) => sql.raw(`CASE WHEN n.lang_code = 'it' THEN coalesce(n.${column}, i.${column}) ELSE n.${column} END`);

export type Text = { card_id: string; lang_code: "en" | "it"; name: string; type_line?: string | null; rules_text?: string | null; attributes?: object };
/** The texts of the cards. Answers with how many it has written. */
export async function writeTexts(trx: Trx, texts: readonly Text[]): Promise<number> {
  const values = sql`n.name, ${kept("type_line")}, ${kept("rules_text")}, CASE WHEN n.lang_code = 'it' THEN i.attributes ELSE '{}' END || coalesce(n.attributes, '{}')`;
  let written = 0;
  for (const part of inParts(texts)) {
    const { numAffectedRows } = await sql`
      MERGE INTO catalog.card_i18n i USING ${rowsOf(part, "card_id bigint, lang_code text, name text, type_line text, rules_text text, attributes jsonb")}
         ON i.card_id = n.card_id AND i.lang_code = n.lang_code
      WHEN MATCHED AND (i.name, i.type_line, i.rules_text, i.attributes) IS DISTINCT FROM (${values}) THEN UPDATE SET (name, type_line, rules_text, attributes) = ROW (${values})
      WHEN NOT MATCHED THEN
        INSERT (card_id, lang_code, name, type_line, rules_text, attributes) VALUES (n.card_id, n.lang_code, n.name, n.type_line, n.rules_text, coalesce(n.attributes, '{}'))`.execute(trx);
    written += Number(numAffectedRows ?? 0);
  }
  return written;
}

/** `prefix` is what the Italian codes of the set begin with, and `day` its Italian release. */
export type ItalianSet = { setId: string; name: string; prefix?: string | null; day?: string | null };
/** The Italian names of the sets. A name that the source does not have any more stays, and so do a prefix and a day. */
export async function writeItalianSets(trx: Trx, sets: readonly ItalianSet[]): Promise<number> {
  const values = sql`n.name, coalesce(n.prefix, i.local_code), coalesce(n.day, i.released_on)`;
  const { numAffectedRows } = await sql`
    MERGE INTO catalog.card_set_i18n i USING ${rowsOf(sets, `"setId" bigint, name text, prefix text, day date`)} ON i.set_id = n."setId" AND i.lang_code = 'it'
    WHEN MATCHED AND (i.name, i.local_code, i.released_on) IS DISTINCT FROM (${values}) THEN UPDATE SET (name, local_code, released_on) = ROW (${values})
    WHEN NOT MATCHED THEN INSERT (set_id, lang_code, name, local_code, released_on) VALUES (n."setId", 'it', n.name, n.prefix, n.day)`.execute(trx);
  return Number(numAffectedRows ?? 0);
}

/** Nobody lists them any more, but who has one keeps it (04, import rule 1). */
export async function retire(trx: Trx, printings: readonly string[]): Promise<number> {
  const { numAffectedRows } = await sql`
    UPDATE catalog.printing SET retired_on = current_date, updated_at = now() WHERE printing_id = ANY (${printings}::bigint[]) AND retired_on IS NULL`.execute(trx);
  return Number(numAffectedRows ?? 0);
}
