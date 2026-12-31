// The lists where a collection, or a set to complete, can be chosen (WU-47, step 5).
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { CustomSetBrief, SetBrief } from "@/contracts/cards-in-common.ts";
import type * as contracts from "@/contracts/collections.ts";
import type { CollectionBrief } from "@/contracts/collections.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { customSetBrief } from "../sql/custom-sets.ts";
import { setBrief } from "../sql/name.ts";
import { placeKey, unknownPlaces } from "../sql/places-of-a-set.ts";
import { hasWords, setWords } from "../sql/search.ts";
import { listed } from "../sql/sets.ts";
import { takes, takesBrief } from "../sql/takes.ts";
import type { Subject } from "../subject.ts";
import { ofGame } from "./limits.ts";

type Person = Pick<Subject, "userId">;
type ToChoose = z.input<typeof contracts.CollectionToChoose>;

/** The shape `CollectionToChoose` of the contracts, for a row `k` of `portfolio.collection`. */
const columns = (viewer: Looks) => sql`k.collection_id::text AS "collectionId", k.name, coalesce(k.hue, 10) AS hue, ${takesBrief(viewer, "k")} AS takes`;
const byName = sql`lower(k.name), k.collection_id`;

/** The collections of a person by name, all of them or the ones where a condition on `k` is true. */
export async function toChoose({ userId }: Person, viewer: Looks, where: RawBuilder<boolean> = sql`true`): Promise<ToChoose[]> {
  return (await sql<ToChoose>`SELECT ${columns(viewer)} FROM portfolio.collection k WHERE k.user_id = ${userId} AND ${where} ORDER BY ${byName}`.execute(db)).rows;
}

/** The collections that take a card, by name. */
export const takingCard = (owner: Person, viewer: Looks, printingId: string) =>
  toChoose(owner, viewer, sql`EXISTS (SELECT 1 FROM catalog.printing p WHERE p.printing_id = ${printingId} AND ${takes("k", "p")})`);
/** The same in few words, for the form that adds copies (WU-45) and the page of a card (WU-46). */
export async function takenBy(owner: Person, viewer: Looks, printingId: string): Promise<z.input<typeof CollectionBrief>[]> {
  return (await takingCard(owner, viewer, printingId)).map(({ collectionId, name, hue }) => ({ collectionId, name, hue }));
}

/** The collections that take at least one of these records of the person, by name. The cards are chosen first, or PostgreSQL reads the whole catalogue. */
export async function takingCopies({ userId }: Person, viewer: Looks, holdingIds: readonly string[]) {
  const { rows } = await sql<z.input<typeof contracts.takingCopies.output>["collections"][number]>`
    WITH chosen AS MATERIALIZED (
      SELECT p.printing_id, p.game_id, p.set_id, h.quantity - h.allocated AS free
        FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
       WHERE h.user_id = ${userId} AND h.holding_id = ANY (${holdingIds}::bigint[]))
    SELECT ${columns(viewer)}, t."takesCards", t."oneOfEach", t."everyFree"
      FROM portfolio.collection k CROSS JOIN LATERAL (
           SELECT count(*)::int AS "takesCards", count(*) FILTER (WHERE p.free > 0)::int AS "oneOfEach", coalesce(sum(p.free), 0)::int AS "everyFree"
             FROM chosen p WHERE ${takes("k", "p")}) t
     WHERE k.user_id = ${userId} AND t."takesCards" > 0 ORDER BY ${byName}`.execute(db);
  return rows;
}

/** The custom sets of a person with these words in the name, in the order they were made. */
export async function customSetsToComplete({ userId }: Person, search: string) {
  const { rows } = await sql<{ brief: z.input<typeof CustomSetBrief>; cards: number }>`
    SELECT ${customSetBrief("c")} AS brief, (SELECT count(*)::int FROM portfolio.custom_set_card l WHERE l.custom_set_id = c.custom_set_id) AS cards
      FROM portfolio.custom_set c WHERE c.user_id = ${userId} AND ${hasWords(sql`c.name`, search)} ORDER BY c.created_at, c.custom_set_id`.execute(db);
  return rows.map(({ brief, cards }) => ({ ...brief, cards }));
}

type Expansions = z.input<typeof contracts.setsToComplete.output>["expansions"];

/** A page of the released expansions of each game, the newest first. The places are counted only for the ones on the page. */
export async function expansionsToComplete(viewer: Looks, game: Scope, search: string, page: number): Promise<Expansions> {
  const first = (page - 1) * PAGE_SIZE;
  const { rows } = await sql<{ game: Expansions[number]["game"]; total: number; items: (z.input<typeof SetBrief> & { places: number })[] }>`
    WITH released AS MATERIALIZED (
      SELECT p.set_id, p.game_id, row_number() OVER (PARTITION BY p.game_id ORDER BY p.released_on DESC, p.name, p.set_id) AS at FROM catalog.card_set p
       WHERE p.released_on <= current_date AND ${await ofGame(game)} AND ${listed("p")} AND ${hasWords(setWords("p"), search)}
    ), page AS MATERIALIZED (SELECT * FROM released WHERE at > ${first} AND at <= ${first + PAGE_SIZE}
    ), places AS (
      SELECT set_id, count(*)::int AS known
        FROM (SELECT DISTINCT p.set_id, ${placeKey("p", "g")} FROM page JOIN catalog.printing p USING (set_id) JOIN catalog.game g ON g.game_id = p.game_id WHERE p.retired_on IS NULL) k
       GROUP BY set_id)
    SELECT g.code AS game, (SELECT count(*)::int FROM released r WHERE r.game_id = g.game_id) AS total,
           (SELECT coalesce(jsonb_agg(${setBrief(viewer, "s")} || jsonb_build_object('places', coalesce(places.known, 0) + ${unknownPlaces("s")}) ORDER BY page.at), '[]')
              FROM page JOIN catalog.card_set s USING (set_id) LEFT JOIN places USING (set_id) WHERE page.game_id = g.game_id) AS items
      FROM catalog.game g WHERE g.game_id IN (SELECT game_id FROM released) ORDER BY array_position('{yugioh,pokemon,magic}'::text[], g.code)`.execute(db);
  return rows.map(({ game, total, items }) => ({ game, sets: { items, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total } }));
}
