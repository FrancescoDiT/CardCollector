// What is left of some filters. Sets, rarities, collections and places can have gone since somebody chose them, and the address can have anything (WU-44, step 1).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/cards.ts";
import type { Filters } from "@/contracts/cards.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { setBrief } from "../sql/name.ts";
import type { Subject } from "../subject.ts";

type Names = z.input<typeof contracts.list.output>["names"];
type Gone = z.input<typeof contracts.Gone>;
type Left = { filters: Filters; gone: Gone };

const NO_NAMES: Names = { sets: [], collections: [], places: [], rarities: [] };

/** The filters without what does not exist, and the names of the rest, for all of them together. A collection or a place of somebody else does not exist. */
export async function stillThere({ userId }: Subject, viewer: Looks, all: readonly Filters[]): Promise<{ left: Left[]; names: Names }> {
  const chosen = (name: keyof Names) => [...new Set(all.flatMap((filters) => filters[name].filter((id) => id !== "none")))];
  const [sets, collections, places, rarities] = [chosen("sets"), chosen("collections"), chosen("places"), chosen("rarities")];
  if (sets.length + collections.length + places.length + rarities.length === 0) return { left: all.map((filters) => ({ filters, gone: { collections: 0, places: 0 } })), names: NO_NAMES };

  const { rows: [found] } = await sql<Names>`
    SELECT ARRAY(SELECT ${setBrief(viewer, "s")} FROM catalog.card_set s WHERE s.set_id = ANY (${sets}::bigint[]) ORDER BY array_position(${sets}::bigint[], s.set_id)) AS sets,
           ARRAY(SELECT jsonb_build_object('collectionId', c.collection_id::text, 'name', c.name, 'hue', coalesce(c.hue, 10)) FROM portfolio.collection c
                  WHERE c.user_id = ${userId} AND c.collection_id = ANY (${collections}::bigint[]) ORDER BY array_position(${collections}::bigint[], c.collection_id)) AS collections,
           ARRAY(SELECT jsonb_build_object('placeId', l.place_id::text, 'name', l.name, 'kind', l.kind) FROM portfolio.place l
                  WHERE l.user_id = ${userId} AND l.place_id = ANY (${places}::bigint[]) ORDER BY array_position(${places}::bigint[], l.place_id)) AS places,
           ARRAY(SELECT jsonb_build_object('rarityId', r.rarity_id::text, 'game', g.code, 'name', r.name) FROM catalog.rarity r JOIN catalog.game g USING (game_id)
                  WHERE r.rarity_id = ANY (${rarities}::int[]) AND r.code <> 'unknown' ORDER BY array_position(${rarities}::int[], r.rarity_id)) AS rarities`.execute(db);
  const names = found!;
  const ids = {
    sets: new Set(names.sets.map(({ setId }) => setId)), collections: new Set(["none", ...names.collections.map(({ collectionId }) => collectionId)]),
    places: new Set(["none", ...names.places.map(({ placeId }) => placeId)]), rarities: new Set(names.rarities.map(({ rarityId }) => rarityId)),
  };
  const left = all.map((asked): Left => {
    const filters = {
      ...asked, sets: asked.sets.filter((id) => ids.sets.has(id)), collections: asked.collections.filter((id) => ids.collections.has(id)),
      places: asked.places.filter((id) => ids.places.has(id)), rarities: asked.rarities.filter((id) => ids.rarities.has(id)),
    };
    return { filters, gone: { collections: asked.collections.length - filters.collections.length, places: asked.places.length - filters.places.length } };
  });
  return { left, names };
}
