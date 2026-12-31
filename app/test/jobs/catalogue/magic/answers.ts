// Small invented answers of Scryfall, and an import that reads them in the place of the real ones.
import { gzipSync } from "node:zlib";
import { vi } from "vitest";
import { importMagic } from "@/jobs/catalogue/magic/import.ts";
import type { Migration, SourceCard, SourceSet } from "@/jobs/catalogue/magic/scryfall.ts";
import { alone } from "@/jobs/context.ts";
import { source } from "@/jobs/http.ts";
import { db, sql } from "@/server/db.ts";
import "../../prices/saved.ts"; // the folder of the files, only of this test

export const running = new AbortController().signal;
export const quick = () => source({ perSecond: 1000, signal: running, waits: [] });

export const set = (code: string, more: Partial<SourceSet> = {}): SourceSet => ({
  id: `set-${code}`, code, name: `Set ${code}`, set_type: "expansion", released_at: "2021-02-05", card_count: 3, digital: false, icon_svg_uri: `https://example.com/${code}.svg?1`, ...more,
});

/** A row of the file: `row("khm", "1", "Axgard Braggart", { lang: "it", printed_name: "Fanfarone di Axgard" })`. The same name is the same card. */
export function row(code: string, number: string, name: string, more: Partial<SourceCard> = {}): SourceCard {
  const { lang = "en" } = more;
  return {
    id: `${code}-${number}-${lang}`, oracle_id: `oracle of ${name}`, lang, name, set: code, set_id: `set-${code}`, collector_number: number, games: ["paper"], layout: "normal",
    type_line: "Creature", oracle_text: `Text of ${name}`, mana_cost: "{1}", cmc: 1, colors: [], color_identity: [], keywords: [], legalities: { legacy: "legal" }, finishes: ["nonfoil", "foil"],
    oversized: false, rarity: "common", released_at: "2021-02-05", image_status: "highres_scan", image_uris: { grid: `https://example.com/grid/${code}-${number}-${lang}.jpg?7` }, ...more,
  };
}
export const italian = (code: string, number: string, name: string, printed: string, more: Partial<SourceCard> = {}) =>
  row(code, number, name, { lang: "it", printed_name: printed, printed_type_line: "Creatura", printed_text: `Testo di ${printed}`, ...more });

export const deleted = (id: string): Migration => ({ migration_strategy: "delete", old_scryfall_id: id });
export const merged = (id: string, to: string): Migration => ({ migration_strategy: "merge", old_scryfall_id: id, new_scryfall_id: to });

/** Without `sets` there is one for each code of the cards. An answer that is null is an error of the server. */
export type Answers = { sets?: SourceSet[] | null; rows?: SourceCard[]; migrations?: Migration[] | null };
type Row = { status: string; error: string | null; version: string | null; stats: Record<string, unknown> };

let files = 0;
/** One import of these answers, a week after the last one. Answers with the rows that it leaves in the log, by job. */
export async function importAnswers({ rows = [], sets = [...new Set(rows.map((one) => one.set))].map((code) => set(code)), migrations = [] }: Answers): Promise<Partial<Record<"sets" | "cards" | "migrations", Row>>> {
  const file = `https://example.com/${++files}.jsonl.gz`;
  const half = Math.ceil((migrations?.length ?? 0) / 2);
  const answers: Record<string, unknown> = {
    "https://api.scryfall.com/sets": sets && { data: sets, has_more: false },
    "https://api.scryfall.com/migrations": migrations && { data: migrations.slice(0, half), has_more: true, next_page: "https://api.scryfall.com/migrations?page=2" },
    "https://api.scryfall.com/migrations?page=2": migrations && { data: migrations.slice(half), has_more: false },
    "https://api.scryfall.com/bulk-data": { data: [{ type: "all_cards", updated_at: new Date(files * 1000).toISOString(), jsonl_download_uri: file }], has_more: false },
    [file]: gzipSync(rows.map((one) => JSON.stringify(one)).join("\n")),
  };
  vi.stubGlobal("fetch", async (address: string) => {
    const body = answers[address];
    return body ? new Response(body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body)) : new Response("", { status: 404 });
  });
  const { rows: [last] } = await sql<{ id: string }>`SELECT coalesce(max(sync_run_id), 0)::text AS id FROM ingest.sync_run`.execute(db);
  await sql`UPDATE ingest.sync_run SET started_at = started_at - interval '7 days'`.execute(db); // the cards are read once a week
  await alone(running, (context) => importMagic(context, quick()));
  const { rows: runs } = await sql<Row & { job: "sets" | "cards" | "migrations" }>`
    SELECT job, status, error, source_version AS version, stats FROM ingest.sync_run WHERE sync_run_id > ${last!.id} ORDER BY sync_run_id`.execute(db);
  return Object.fromEntries(runs.map(({ job, ...run }) => [job, run]));
}

/** The printings in the order of set and number, with their cards and the ids that lead to them. */
export const printings = async () =>
  (await sql<{ at: string; card: string; ids: string[]; retired: boolean; id: string }>`
    SELECT s.code || ' ' || p.collector_number AS at, c.name AS card, ARRAY(SELECT external_id FROM catalog.printing_ref r WHERE r.printing_id = p.printing_id ORDER BY 1) AS ids,
           p.retired_on IS NOT NULL AS retired, p.printing_id::text AS id
      FROM catalog.printing p JOIN catalog.card c USING (card_id) JOIN catalog.card_set s USING (set_id) ORDER BY s.code, p.collector_number COLLATE catalog.by_number`.execute(db)).rows;

/** The versions of a number, with their products. */
export const versions = async (code: string, number: string) =>
  (await sql<{ id: string; finish: string; size: string; manual: boolean; cardmarket: string | null; tcgplayer: string | null; price: string | null }>`
    SELECT v.variant_id::text AS id, v.finish, v.size, v.is_manual AS manual, max(r.external_id) FILTER (WHERE x.code = 'cardmarket') AS cardmarket,
           max(r.external_id) FILTER (WHERE x.code = 'tcgplayer') AS tcgplayer, max(c.reference_price)::text AS price
      FROM catalog.printing_variant v JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id)
      LEFT JOIN market.product_ref r USING (variant_id) LEFT JOIN ingest.source x USING (source_id) LEFT JOIN market.price_current c USING (variant_id)
     WHERE s.code = ${code} AND p.collector_number = ${number} GROUP BY v.variant_id ORDER BY v.variant_id`.execute(db)).rows;
export const versionId = async (code: string, number: string, finish = "normal") => (await versions(code, number)).find((one) => one.finish === finish)!.id;

/** Where the copies of a person are: "khm 1 normal it 2". */
export const copies = async (userId: string) =>
  (await sql<{ line: string }>`
    SELECT concat_ws(' ', s.code, p.collector_number, v.finish, h.lang_code, h.quantity) AS line FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id)
      JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id) WHERE h.user_id = ${userId} ORDER BY 1`.execute(db)).rows.map(({ line }) => line);
