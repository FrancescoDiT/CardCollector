// Finds the cards of many typed codes at once: one for the quick entry, all the ones of a file for the import (WU-52, step 4).
import "server-only";
import type { z } from "zod";
import type { CardLanguage, Game } from "@/contracts/values.ts";
import { lettersOf } from "@/lib/quick-entry.ts";
import { bareCode } from "@/lib/words.ts";
import { db, sql } from "../db.ts";
import { gameIds } from "../sql/games.ts";
import { wholeCode } from "../sql/search.ts";

/** What comes before the dash or the space, "LOB", and what comes after it, "IT005", "199/165". A code without a separator is all in `set`. */
export type TypedCode = { set: string; number: string | null };
export type CardOfCode = {
  printingId: string;
  game: z.output<typeof Game>;
  /** The source has withdrawn it. The import takes it only when nothing else fits, and the quick entry never. */
  retired: boolean;
};
export type Lookup = {
  /** Some set, or some card, has this first part. */
  knownSet: boolean;
  /** The language that a Yu-Gi-Oh! code says, "IT005". In the other games a code says none. */
  lang: z.output<typeof CardLanguage> | null;
  cards: CardOfCode[];
};

/** Letters, digits without the zeros in front, what follows, and a total that does not count. */
const NUMBER = "^([a-z]*)0*([0-9]+)([^0-9/]*)(?:/.*)?$";

/**
 * How far the letters of a printed Yu-Gi-Oh! number are from the typed ones. The same letters come first, because LOB-E005 and LOB-EN005 are two cards. Then the
 * same language written in the other way, then English or none, then any. Null when the letters of the deck are others: that is another card.
 */
export function distance(typed: string, printed: string): number | null {
  if (typed === printed) return 0;
  const [asked, found] = [lettersOf(typed), lettersOf(printed)];
  if (asked.rest !== found.rest) return null;
  if (asked.lang !== null && asked.lang === found.lang) return 1;
  return found.lang === null || found.lang === "en" ? 2 : 3;
}

/** "LOB005" or "199/165". Only digits are not a code, also with a star: 3 is the number of 168 cards, and what is in the field while "3 LOB-005" is typed. */
const isWhole = (text: string) => /^\d+\/\d+$/.test(text) || /[a-z]/.test(bareCode(text));

type Match = { at: number; id: string; game: number; retired: boolean; typed: string | null; printed: string | null };

/** The closest cards, among the ones that are still in the source and among the withdrawn ones. */
function closest(matches: Match[], games: ReadonlyMap<number, CardOfCode["game"]>): CardOfCode[] {
  const near = new Map<string, Match & { far: number }>();
  for (const match of matches) {
    const far = match.typed === null || match.printed === null ? 0 : distance(match.typed, match.printed);
    if (far !== null && far < (near.get(match.id)?.far ?? Infinity)) near.set(match.id, { ...match, far });
  }
  const all = [...near.values()];
  return all.flatMap(({ id, game, retired, far }) => {
    // Each game by itself: MRD is an expansion of Yu-Gi-Oh! and one of Magic.
    const best = Math.min(...all.filter((other) => other.game === game && other.retired === retired).map((other) => other.far));
    return far === best ? { printingId: id, game: games.get(game)!, retired } : [];
  });
}

/** The answers are in the order of the codes. */
export async function lookUp(codes: readonly TypedCode[]): Promise<Lookup[]> {
  const ids = await gameIds();
  const games = new Map(Object.entries(ids).map(([code, id]) => [id, code as CardOfCode["game"]]));
  const sets = codes.map(({ set }) => set.toLowerCase());
  const numbers = codes.map(({ number }) => number?.toLowerCase() ?? null);
  const whole = codes.map(({ set, number }) => (number === null && isWhole(set) ? wholeCode(set) : null));

  const byNumber = sql<Match>`
    WITH asked AS MATERIALIZED (
      SELECT a.at::int AS at, a.set_code, a.number, regexp_match(a.number, ${NUMBER}) AS parts
        FROM unnest(${sets}::text[], ${numbers}::text[]) WITH ORDINALITY a (set_code, number, at) WHERE a.number IS NOT NULL
    ), wanted AS MATERIALIZED (SELECT DISTINCT set_code FROM asked), printed AS MATERIALIZED (
      SELECT w.set_code, p.printing_id, p.game_id, p.retired_on, n.number, regexp_match(n.number, ${NUMBER}) AS parts
        FROM wanted w JOIN catalog.printing_i18n i ON lower(split_part(i.printed_code, '-', 1)) = w.set_code JOIN catalog.printing p USING (printing_id)
        CROSS JOIN LATERAL (SELECT lower(substr(i.printed_code, strpos(i.printed_code, '-') + 1)) AS number) n
       WHERE p.game_id = ${ids.yugioh} AND strpos(i.printed_code, '-') > 0
       UNION ALL
      SELECT w.set_code, p.printing_id, p.game_id, p.retired_on, n.number, regexp_match(n.number, ${NUMBER})
        FROM wanted w JOIN (SELECT DISTINCT s.set_id, k.code FROM catalog.card_set s, unnest(ARRAY[lower(s.code), split_part(lower(s.code), ':', 1)]) k (code) WHERE s.game_id <> ${ids.yugioh}) k
          ON k.code = w.set_code -- a gallery, "LOR:TG", has the code of its expansion on the card
        JOIN catalog.printing p ON p.set_id = k.set_id CROSS JOIN LATERAL (SELECT lower(p.collector_number) AS number) n
    )
    SELECT DISTINCT a.at, p.printing_id AS id, p.game_id AS game, p.retired_on IS NOT NULL AS retired,
           CASE WHEN p.game_id = ${ids.yugioh} THEN a.parts[1] END AS typed, CASE WHEN p.game_id = ${ids.yugioh} THEN p.parts[1] END AS printed
      FROM asked a JOIN printed p ON p.set_code = a.set_code AND coalesce(p.parts[2] || ' ' || p.parts[3], '=' || p.number) = coalesce(a.parts[2] || ' ' || a.parts[3], '=' || a.number)
     WHERE (p.game_id = ${ids.yugioh} OR p.parts[1] IS NOT DISTINCT FROM a.parts[1]) AND EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id)`;
  const byWhole = sql<Match>`
    SELECT a.at::int AS at, s.printing_id AS id, s.game_id AS game, s.is_retired AS retired, NULL AS typed, NULL AS printed
      FROM unnest(${whole}::text[]) WITH ORDINALITY a (code, at) JOIN catalog.printing_search s ON s.words ~ a.code`;
  const known = sql<{ code: string }>`
    SELECT k.code FROM (SELECT DISTINCT code FROM unnest(${sets}::text[]) a (code)) k
     WHERE k.code IN (SELECT unnest(ARRAY[lower(code), split_part(lower(code), ':', 1)]) FROM catalog.card_set WHERE code IS NOT NULL)
        OR EXISTS (SELECT 1 FROM catalog.printing_i18n i JOIN catalog.printing p USING (printing_id) WHERE lower(split_part(i.printed_code, '-', 1)) = k.code AND p.game_id = ${ids.yugioh})`;

  const rows = [...(numbers.some((number) => number !== null) ? (await byNumber.execute(db)).rows : []), ...(whole.some((code) => code !== null) ? (await byWhole.execute(db)).rows : [])];
  const knownSets = new Set((await known.execute(db)).rows.map(({ code }) => code));
  const matches = Map.groupBy(rows, ({ at }) => at);
  return codes.map(({ number }, i) => {
    const cards = closest(matches.get(i + 1) ?? [], games);
    return { knownSet: cards.length > 0 || (knownSets.has(sets[i]!) && !(number === null && /^[0-9]+$/.test(sets[i]!))), lang: number === null ? null : lettersOf(number).lang, cards };
  });
}
