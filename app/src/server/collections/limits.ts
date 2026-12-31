// What a collection takes: the limits that a person chooses, and the copies that they leave out (WU-47, steps 1 and 6).
import "server-only";
import type { z } from "zod";
import type { LimitChoice } from "@/contracts/collections.ts";
import type { cardNotAccepted, cardsDoNotFit } from "@/contracts/errors.ts";
import type { Scope } from "../catalogue/find.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { gameIds } from "../sql/games.ts";
import { ofCopy, printingBrief, rarityTells } from "../sql/printing.ts";
import { takes } from "../sql/takes.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import type { Goal } from "./moves.ts";

type Person = Pick<Subject, "userId">;
/** `code` is the one of the expansion to complete. */
export type Collection = Goal & { id: string; name: string; code: string | null };

/** Null when the person has no such collection. */
export async function collectionOf(q: Reader, { userId }: Person, collectionId: string): Promise<Collection | null> {
  const { rows: [found] } = await sql<Collection>`
    SELECT k.collection_id::text AS id, k.name, k.game_id::text AS game, k.followed_set_id::text AS set, k.custom_set_id::text AS custom, s.code
      FROM portfolio.collection k LEFT JOIN catalog.card_set s ON s.set_id = k.followed_set_id WHERE k.collection_id = ${collectionId} AND k.user_id = ${userId}`.execute(q);
  return found ?? null;
}

const NO_LIMITS: Goal = { game: null, set: null, custom: null };

/**
 * The limits for a choice. Without a set (null) the limit to one game of `now` stays. The answer is null when the set does not exist, or is a custom one of somebody
 * else: the database would say later that no card fits.
 */
export async function goalFor(q: Reader, { userId }: Person, choice: z.output<typeof LimitChoice> | null, now = NO_LIMITS): Promise<Goal | null> {
  if (choice === null) return { ...NO_LIMITS, game: now.game };
  if (choice.kind === "all") return NO_LIMITS;
  const { rows: [goal] } = await (choice.kind === "game"
    // Not with `gameIds`: the first time it would wait for a second connection while the transaction has one
    ? sql<Goal>`SELECT game_id::text AS game, NULL AS set, NULL AS custom FROM catalog.game WHERE code = ${choice.game}`
    : choice.kind === "set"
    ? sql<Goal>`SELECT game_id::text AS game, set_id::text AS set, NULL AS custom FROM catalog.card_set WHERE set_id = ${choice.setId}`
    : sql<Goal>`SELECT NULL AS game, NULL AS set, custom_set_id::text AS custom FROM portfolio.custom_set WHERE custom_set_id = ${choice.customSetId} AND user_id = ${userId}`).execute(q);
  return goal ?? null;
}

/** Limits as a row for `takes`, with the names of the columns of a collection. */
export const rowOf = ({ game, set, custom }: Goal) => sql`(SELECT ${game}::smallint AS game_id, ${set}::bigint AS followed_set_id, ${custom}::bigint AS custom_set_id)`;

/** Whether a collection, a row `k`, can hold a card of the chosen game. */
export async function canHold(game: Scope) {
  if (game === null) return sql<boolean>`true`;
  const id = (await gameIds())[game];
  return sql<boolean>`CASE WHEN k.custom_set_id IS NULL THEN k.game_id IS NULL OR k.game_id = ${id}
    ELSE EXISTS (SELECT 1 FROM portfolio.custom_set_card l JOIN catalog.printing p USING (printing_id) WHERE l.custom_set_id = k.custom_set_id AND p.game_id = ${id}) END`;
}
/** Whether a card, a row `p` of `catalog.printing`, is of the chosen game. */
export const ofGame = async (game: Scope) => (game === null ? sql<boolean>`true` : sql<boolean>`p.game_id = ${(await gameIds())[game]}`);

// ---------- one card ----------

/** The details of `cardNotAccepted`. Null for a collection that takes every card. */
export function refusalOf({ id, name, game, set, custom }: Collection): z.input<typeof cardNotAccepted> | null {
  const limit = set ? "set" : custom ? "customSet" : game ? "game" : null;
  return limit && { collectionId: id, name, limit };
}

/**
 * Whether a collection takes a card, for what the database does not check by itself, like a wish. Null means `notFound`: the collection is of another person, or
 * the card does not exist. Otherwise `refusal` has the details of `cardNotAccepted`, or is null when it takes the card.
 */
export async function askCollection(q: Reader, owner: Person, collectionId: string, printingId: string) {
  const collection = await collectionOf(q, owner, collectionId);
  if (!collection) return null;
  const { rows: [card] } = await sql<{ fits: boolean }>`SELECT ${takes("k", "p")} AS fits FROM ${rowOf(collection)} k, catalog.printing p WHERE p.printing_id = ${printingId}`.execute(q);
  return card ? { refusal: card.fits ? null : refusalOf(collection) } : null;
}

// ---------- the copies that do not fit ----------

const MOST_ROWS = 100;
type Question = z.input<typeof cardsDoNotFit>;

/** The details of `cardsDoNotFit`: the copies that a new set, or a new list, would send away. By collection, then by record, as `outsideList` gives them. */
export async function whatDoesNotFit(q: Reader, viewer: Looks, leaving: ReadonlyMap<string, ReadonlyMap<string, number>>): Promise<Question> {
  const all = [...leaving].flatMap(([collection, records]) => [...records].map(([h, n]) => ({ collection, h, n })));
  const { rows } = await sql<Omit<Question["collections"][number], "rows"> & { rows: Question["collections"][number]["rows"] | null }>`
    WITH gone AS MATERIALIZED (
      SELECT x.collection AS collection_id, x.h AS holding_id, x.n, h.variant_id, h.lang_code, h.condition_code, v.printing_id
        FROM jsonb_to_recordset(${JSON.stringify(all)}::jsonb) AS x (collection bigint, h bigint, n int) JOIN portfolio.holding h ON h.holding_id = x.h JOIN catalog.printing_variant v USING (variant_id)
    ), first AS (
      SELECT g.*, row_number() OVER (
               ORDER BY lower(k.name), g.collection_id, ${viewer.language === "it" ? sql`s.order_it` : sql`s.order_en`} NULLS LAST, g.variant_id, g.holding_id) AS at
        FROM gone g JOIN portfolio.collection k USING (collection_id) LEFT JOIN catalog.printing_search s USING (printing_id) ORDER BY at LIMIT ${MOST_ROWS}
    )
    SELECT k.collection_id::text AS "collectionId", k.name, (SELECT sum(g.n)::int FROM gone g WHERE g.collection_id = k.collection_id) AS copies,
           (SELECT jsonb_agg(jsonb_build_object('holdingId', f.holding_id::text, 'printing', ${printingBrief(viewer, "p", ofCopy(sql`f.lang_code`))}, 'version', ${versionBrief("v")},
                                                'lang', f.lang_code, 'condition', f.condition_code, 'rarityTells', ${rarityTells("p")}, 'copies', f.n) ORDER BY f.at)
              FROM first f JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p ON p.printing_id = f.printing_id WHERE f.collection_id = k.collection_id) AS rows
      FROM portfolio.collection k WHERE k.collection_id IN (SELECT collection_id FROM gone) ORDER BY lower(k.name), k.collection_id`.execute(q);
  return { copies: all.reduce((sum, { n }) => sum + n, 0), collections: rows.map((row) => ({ ...row, rows: row.rows ?? [] })) };
}
