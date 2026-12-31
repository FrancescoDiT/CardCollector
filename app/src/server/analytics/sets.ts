import "server-only";
import type { z } from "zod";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { setBrief } from "../sql/name.ts";

type Brief = z.input<typeof SetBrief>;

/** Some expansions in few words, read once the ones to show are known: a binder can have more than a thousand. */
export async function setsById(viewer: Looks, setIds: readonly string[]): Promise<Map<string, Brief>> {
  const { rows } = await sql<{ brief: Brief }>`SELECT ${setBrief(viewer, "s")} AS brief FROM catalog.card_set s WHERE s.set_id = ANY (${setIds}::bigint[])`.execute(db);
  return new Map(rows.map(({ brief }) => [brief.setId, brief]));
}
