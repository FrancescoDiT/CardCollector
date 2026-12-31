// The cards of the small database (test/database/small.ts), found by the code that is printed on them.
import type pg from "pg";
import { CompiledQuery } from "kysely";
import { db, type Reader } from "@/server/db.ts";
import { findVersion, onlyOne, writeSets, type Card, type Set, type Version } from "../database/catalogue.ts";
import { connect } from "../database/template.ts";

export type { Card, Version };

/** `version("LOB-005", "first")`, `version("fin 115", "foil")`, `version("RA05-EN057", null, { rarity: "Secret Rare" })`. Without words it is the first version. */
export async function version(code: string, words?: string | null, which?: { rarity?: string; name?: string }, from: Reader = db): Promise<Version> {
  const { text, values } = findVersion(code, words, which);
  return onlyOne((await from.executeQuery(CompiledQuery.raw(text, values) as CompiledQuery<Version>)).rows, code);
}

/** What the app has no right to do, such as writing the catalogue: only to prepare a test. */
export async function asOwner<Result>(work: (owner: pg.Client) => Promise<Result>): Promise<Result> {
  const owner = await connect(process.env.OWNER_DATABASE_URL);
  return work(owner).finally(() => owner.end());
}

/** More expansions and cards, only in the database of this file. An expansion that is already there, by game and slug, gets the new cards. */
export const addCards = (...sets: Set[]) => asOwner((owner) => writeSets(owner, sets));

/** The database without cards and without what people own, for a test that imports. The accounts stay. */
export const withoutCards = () =>
  asOwner((owner) => owner.query("TRUNCATE catalog.card_set, catalog.card, catalog.rarity, market.price_current, market.price_history, ingest.sync_run RESTART IDENTITY CASCADE"));
