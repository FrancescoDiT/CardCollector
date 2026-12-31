// Small invented answers of YGOPRODeck, and an import that reads them in the place of the real ones.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, vi } from "vitest";
import { importYugioh } from "@/jobs/catalogue/yugioh/import.ts";
import { alone } from "@/jobs/context.ts";
import { source } from "@/jobs/http.ts";
import { record } from "@/jobs/record.ts";
import { db, sql } from "@/server/db.ts";

type Printing = [set: string, code: string, rarity: string];
type Card = {
  id: number;
  name: string;
  it?: string;
  /** The id in the Italian answer, when it is another one. */
  itId?: number;
  konami?: number;
  beta?: number;
  images?: number[];
  frame?: string;
  printings?: Printing[];
  more?: object;
};
export type Source = { sets?: { set_name: string; [field: string]: unknown }[]; cards: Card[]; /** Italian records that belong to no card of the list. */ italian?: object[] };

export const running = new AbortController().signal;
export const quick = () => source({ perSecond: 1000, signal: running, waits: [] });
const folder = await mkdtemp(join(tmpdir(), "yugioh-"));
process.env.DATA_DIR = folder;
afterAll(() => rm(folder, { recursive: true }));

const english = ({ id, name, konami, beta, images = [id], frame = "effect", printings, more }: Card) => ({
  id, name, desc: `Text of ${name}`, humanReadableCardType: "Effect Monster", frameType: frame, race: "Warrior", atk: 1000, def: null,
  card_images: images.map((image) => ({ id: image, image_url: `https://example.com/${image}.jpg`, image_url_small: `https://example.com/small/${image}.jpg` })),
  misc_info: [{ konami_id: konami, beta_id: beta }],
  card_sets: printings?.map(([set_name, set_code, set_rarity]) => ({ set_name, set_code, set_rarity, set_price: "0" })),
  ...more,
});

/** Answers to `fetch` until the next call, and to every address that is not of this list with an error. */
export function answer(answers: Record<string, unknown>) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (address: string) => {
    asked.push(address);
    const path = Object.keys(answers).find((one) => address.endsWith(one));
    const body = path === undefined ? undefined : answers[path];
    return body === undefined ? new Response("", { status: 404 }) : new Response(body instanceof Uint8Array ? new Uint8Array(body) : typeof body === "string" ? body : JSON.stringify(body));
  });
  return asked;
}

/** An answer without an Italian text would be refused. */
const NOBODY = { id: 99999999, name: "Nessuno", name_en: "Nobody", desc: "" };

export const ygoprodeckAnswers = ({ sets, cards, italian = [NOBODY] }: Source, version = "1") => ({
  "/checkDBVer.php": [{ database_version: version, last_update: "2026-12-25 10:00:00" }],
  "/cardsets.php": sets ?? [...new Set(cards.flatMap(({ printings = [] }) => printings.map(([name]) => name)))].map((set_name) => ({ set_name, set_code: "SET", num_of_cards: 1 })),
  "/cardinfo.php?misc=yes": { data: cards.map(english) },
  "/cardinfo.php?language=it": { data: [...cards.filter(({ it }) => it).map(({ id, itId = id, name, it }) => ({ id: itId, name: it, name_en: name, desc: `Testo di ${it}` })), ...italian] },
});

/** One import of these answers. Answers with the two rows that it leaves in the log. */
export async function importAnswers(answers: Source | Record<string, unknown>) {
  answer("cards" in answers ? ygoprodeckAnswers(answers as Source) : answers);
  await alone(running, (context) => record(context, { job: "sets", source: "ygoprodeck" }, (sets) => importYugioh(context, sets, quick())).then(() => {}));
  const { rows } = await sql<{ job: string; status: string; error: string | null; stats: Record<string, unknown> }>`
    SELECT job, status, error, stats FROM ingest.sync_run ORDER BY sync_run_id DESC LIMIT 2`.execute(db);
  return { cards: rows[0]!, sets: rows[1]! };
}

export type Row = { card: string; it: string | null; set: string; code: string; rarity: string; art: string; retired: boolean; itCode: string | null; image: string | null; versions: string[]; printingId: string };
/** The printings in the order of their codes, without the ones that are there only to make a number. */
export async function printings(): Promise<Row[]> {
  const { rows } = await sql<Row>`
    SELECT c.name AS card, (SELECT name FROM catalog.card_i18n i WHERE i.card_id = c.card_id AND lang_code = 'it') AS it, s.slug AS set, p.collector_number AS code, r.name AS rarity,
           p.art_key AS art, p.retired_on IS NOT NULL AS retired, it.printed_code AS "itCode", en.image_small_url AS image, p.printing_id::text AS "printingId",
           ARRAY(SELECT v.edition FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id ORDER BY 1) AS versions
      FROM catalog.printing p JOIN catalog.card c USING (card_id) JOIN catalog.card_set s USING (set_id) LEFT JOIN catalog.rarity r USING (rarity_id)
      LEFT JOIN catalog.printing_i18n it ON it.printing_id = p.printing_id AND it.lang_code = 'it' LEFT JOIN catalog.printing_i18n en ON en.printing_id = p.printing_id AND en.lang_code = 'en'
     WHERE c.name <> 'Filler' ORDER BY p.collector_number, r.name, p.art_key, c.name`.execute(db);
  return rows;
}

/** Two copies of the first version of a printing, for mario. */
export async function own(printingId: string): Promise<void> {
  await sql`
    WITH h AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
      SELECT user_id, (SELECT min(variant_id) FROM catalog.printing_variant WHERE printing_id = ${printingId}), 'it', 'NM' FROM portfolio.app_user WHERE username = 'mario' RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 2, 'pack', current_date - 10 FROM h`.execute(db);
}
/** What mario has, by the name of the card. */
export const owned = async () =>
  (await sql<{ card: string; code: string; copies: number }>`
    SELECT c.name AS card, p.collector_number AS code, h.quantity AS copies FROM portfolio.holding h JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id)
      JOIN catalog.card c USING (card_id) WHERE h.quantity > 0 ORDER BY 1`.execute(db)).rows;
