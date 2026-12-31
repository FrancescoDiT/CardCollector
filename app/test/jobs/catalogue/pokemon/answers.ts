// A small TCGdex with invented answers, on the address that `ingest.source` has in the database of this file.
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll } from "vitest";
import { pokemonCatalogue } from "@/jobs/catalogue/pokemon/import.ts";
import { alone } from "@/jobs/context.ts";
import { db, sql } from "@/server/db.ts";

type Answer = Record<string, unknown>;
/** `it` is what the Italian answer has of its own. Without it the card does not exist in Italian. */
export type Card = Answer & { id: string; name: string; it?: Answer };
export type Set = Answer & { id: string; name: string; it?: string; cards: Card[] };

export const source: { sets: Set[]; asked: string[]; onAsk: (path: string) => void } = { sets: [], asked: [], onAsk: () => {} };

/** In Italian their list is never empty. */
const NOBODY: Set = { id: "nobody", name: "Nobody", cards: [] };
const listOf = (cards: Card[]) => cards.map(({ id, name }) => ({ id, localId: id, name }));
function answerTo(path: string): unknown {
  const [language, what, id] = path.split("/").slice(1).map(decodeURIComponent);
  const isItalian = language === "it";
  if (id === undefined) {
    const sets = source.sets.filter(({ it }) => !isItalian || it !== undefined);
    return (sets.length > 0 ? sets : [NOBODY]).map(({ id, cards, cardCount }) => ({ id, name: id, cardCount: cardCount ?? { total: cards.length, official: cards.length } }));
  }
  if (what === "sets") {
    const set = source.sets.find((one) => one.id === id);
    if (!set || (isItalian && set.it === undefined)) return undefined;
    const { it, cards, ...rest } = set;
    const cardCount = { total: cards.length, official: cards.length };
    return { serie: { id: "x", name: "Invented" }, cardCount, ...rest, ...(isItalian && { name: it }), cards: listOf(isItalian ? cards.filter((card) => card.it) : cards) };
  }
  const { it, ...card } = source.sets.flatMap(({ cards }) => cards).find((one) => one.id === id) ?? { id: "", name: "" };
  if (card.id === "" || "isMissing" in card || (isItalian && !it)) return undefined;
  return { category: "Pokemon", localId: id.slice(id.lastIndexOf("-") + 1), rarity: "Common", ...card, ...(isItalian && { category: "Pokémon", rarity: "Comune", ...(it as Answer) }) };
}

const server = createServer((request, response) => {
  source.asked.push(request.url!);
  source.onAsk(request.url!);
  const answer = answerTo(request.url!);
  response.writeHead(answer === undefined ? 404 : 200, { "Content-Type": "application/json" }).end(JSON.stringify(answer ?? { title: "not found" }));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
await sql`UPDATE ingest.source SET base_url = ${`http://127.0.0.1:${(server.address() as AddressInfo).port}`} WHERE code = 'tcgdex'`.execute(db);
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

export type Row = { job: string; status: string; error: string | null; stats: Record<string, unknown> };

/** The import of these sets, or of what the source has already. Answers with its rows of the log and with what it asked. */
export async function importSets(sets: Set[] = source.sets, only: string[] = [], stop = new AbortController()): Promise<{ sets: Row; cards: Row; asked: string[] }> {
  Object.assign(source, { sets, asked: [] });
  const { rows: [last] } = await sql<{ id: string }>`SELECT coalesce(max(sync_run_id), 0)::text AS id FROM ingest.sync_run`.execute(db);
  await alone(stop.signal, (context) => pokemonCatalogue(context, only, 1000));
  const { rows } = await sql<Row>`SELECT job, status, error, stats FROM ingest.sync_run WHERE sync_run_id > ${last!.id} ORDER BY sync_run_id`.execute(db);
  return { sets: rows[0]!, cards: rows[1]!, asked: source.asked };
}

/** Once the first import is over: all these sets again, also the ones that are not due. */
export const importAgain = (sets: Set[] = source.sets) => importSets(sets, sets.map(({ id }) => id));

export type SavedVersion = { id: string; words: string; mark: string | null; unconfirmed: boolean; cardmarket: string | null; tcgplayer: string | null };
/** The versions of a card, in the order of every screen (WU-43, step 7). */
export async function versionsOf(card: string): Promise<SavedVersion[]> {
  const product = (code: string) => sql`(SELECT string_agg(external_id, ' ') FROM market.product_ref JOIN ingest.source USING (source_id) WHERE code = ${code} AND variant_id = v.variant_id)`;
  return (await sql<SavedVersion>`
    SELECT v.variant_id::text AS id, concat_ws(' ', v.finish, nullif(v.edition, 'none'), nullif(v.detail, ''), nullif(v.size, 'standard')) AS words,
           v.attributes->>'tcgdex_variant_id' AS mark, v.attributes ? 'unconfirmed' AS unconfirmed, ${product("cardmarket")} AS cardmarket, ${product("tcgplayer")} AS tcgplayer
      FROM catalog.printing_variant v JOIN catalog.printing_ref r USING (printing_id) WHERE r.external_id = ${card}
     ORDER BY v.size = 'jumbo', v.detail <> '', array_position('{none,first,unlimited}', v.edition), array_position('{normal,holo,reverse}', v.finish), v.detail, v.variant_id`.execute(db)).rows;
}
export const wordsOf = async (card: string) => (await versionsOf(card)).map(({ words }) => words);
