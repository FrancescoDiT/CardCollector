import "server-only";
import { sql } from "../db.ts";

/** The expansions of Magic that a person waits for. The others are promos, tokens and boxes, and with them the news would be twice as many. */
const MAGIC_KINDS = ["core", "expansion", "masters", "eternal", "draft_innovation", "commander"];

/** Whether a release is news for everybody: every expansion, and in Magic only these kinds. The page of the sets shows them all, and a reminder works for any. `set` and `game` are rows of the query around. */
export const isMain = (set: string, game: string) => sql<boolean>`(${sql.ref(`${game}.code`)} <> 'magic' OR coalesce(${sql.ref(`${set}.set_type`)}, '') = ANY (${MAGIC_KINDS}::text[]))`;
