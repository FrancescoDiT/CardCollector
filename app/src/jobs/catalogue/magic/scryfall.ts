// What Scryfall answers, with only the fields that are read here. The file of the cards stays in DATA_DIR/sources/scryfall.
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { source, type Source } from "../../http.ts";

const API = "https://api.scryfall.com";

export type SourceSet = {
  id: string;
  code: string;
  name: string;
  set_type?: string;
  block?: string;
  parent_set_code?: string;
  released_at?: string;
  card_count: number;
  printed_size?: number;
  digital: boolean;
  icon_svg_uri?: string;
};

/** An id that is not of a card any more. Only a `merge` has the id that takes its place. */
export type Migration = { migration_strategy: string; old_scryfall_id: string; new_scryfall_id?: string };

export type SourceFace = {
  oracle_id?: string;
  name: string;
  printed_name?: string;
  /** Printed in place of the name, as "Godzilla, King of the Monsters". */
  flavor_name?: string;
  type_line?: string;
  printed_type_line?: string;
  oracle_text?: string;
  printed_text?: string;
  mana_cost?: string;
  colors?: string[];
  power?: string;
  toughness?: string;
  image_uris?: { grid?: string };
};
/** One printing in one language. */
export type SourceCard = SourceFace & {
  id: string;
  lang: string;
  set_id: string;
  set: string;
  collector_number: string;
  games: string[];
  layout: string;
  cmc?: number;
  color_identity: string[];
  keywords: string[];
  legalities: Record<string, string>;
  card_faces?: SourceFace[];
  finishes: string[];
  oversized: boolean;
  rarity: string;
  artist?: string;
  released_at: string;
  image_status: string;
  cardmarket_id?: number;
  tcgplayer_id?: number;
  tcgplayer_etched_id?: number;
};

/** Half of what they allow. Who insists after a 429 can be banned, and `source` waits a minute at least. */
export const scryfall = (signal: AbortSignal) => source({ perSecond: 5, signal, headers: { Accept: "application/json" } });

type Page<T> = { data: T[]; has_more: boolean; next_page?: string };
async function list<T>(from: Pick<Source, "json">, path: string): Promise<T[]> {
  const all: T[] = [];
  for (let next: string | undefined = `${API}/${path}`; next; ) {
    const page: Page<T> = await from.json(next);
    if (!Array.isArray(page.data)) throw new Error(`${next} has no list`);
    all.push(...page.data);
    next = page.has_more ? page.next_page : undefined;
  }
  return all;
}

export const readSets = (from: Pick<Source, "json">) => list<SourceSet>(from, "sets");
export const readMigrations = (from: Pick<Source, "json">) => list<Migration>(from, "migrations");

/** Downloads the file with every card in every language, 219 MB, unless it is already here. Only the last one stays. */
export async function downloadCards(from: Pick<Source, "json" | "save">): Promise<{ path: string; version: string }> {
  const files = await list<{ type: string; updated_at: string; jsonl_download_uri?: string }>(from, "bulk-data");
  const file = files.find(({ type }) => type === "all_cards");
  if (!file?.jsonl_download_uri) throw new Error("bulk-data has no address for all_cards");
  const folder = join(process.env.DATA_DIR!, "sources", "scryfall");
  const name = `all-cards-${file.updated_at.replace(/\D/g, "")}.jsonl.gz`;
  await mkdir(folder, { recursive: true });
  for (const old of await readdir(folder)) if (old.startsWith("all-cards-") && old !== name) await rm(join(folder, old));
  const path = join(folder, name);
  if (!(await stat(path).catch(() => null))) await from.save(file.jsonl_download_uri, path);
  return { path, version: file.updated_at };
}
