// What the window of a custom set opens with (WU-48, step 2).
import "server-only";
import type { z } from "zod";
import { MAX_CARDS, type draft } from "@/contracts/custom-sets.ts";
import { collectionOf } from "../collections/limits.ts";
import { inOrder } from "../collections/view.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount } from "../sql/price.ts";
import { printingBrief, toGet } from "../sql/printing.ts";
import type { Subject } from "../subject.ts";
import { customSetOf } from "./card-list.ts";
import { cheapestOf } from "./owned.ts";

type Draft = z.input<typeof draft.output>;
type Start = Pick<Draft, "name" | "description"> & { cards: string[] };

/** Null when the collection or the set is not there. */
async function startOf(q: Reader, owner: Subject, viewer: Looks, from: z.output<typeof draft.input>["from"]): Promise<Start | null> {
  if (from.kind === "nothing") return { name: "", description: "", cards: [] };
  if (from.kind === "customSet") {
    const set = await customSetOf(q, owner, from.customSetId);
    return set && { ...set, description: set.description ?? "" };
  }
  const collection = await collectionOf(q, owner, from.collectionId);
  if (!collection) return null;
  const { cards } = await inOrder(q, owner, viewer, collection, { order: collection.set || collection.custom ? "number" : "hand" });
  return { name: "", description: "", cards: [...new Set(cards.map(({ printing }) => printing))] };
}

export async function draftOf(q: Reader, owner: Subject, viewer: Looks, from: z.output<typeof draft.input>["from"]): Promise<Draft | null> {
  const start = await startOf(q, owner, viewer, from);
  if (!start) return null;
  const { rows: cards } = await sql<{ card: Draft["cards"][number] }>`
    SELECT ${printingBrief(viewer, "p", toGet())} || jsonb_build_object('lowest', ${amount(viewer, sql`cheapest.eur`)}) AS card
      FROM unnest(${start.cards.slice(0, MAX_CARDS)}::bigint[]) WITH ORDINALITY AS o (printing_id, at) JOIN catalog.printing p USING (printing_id)
      CROSS JOIN LATERAL ${cheapestOf(owner, sql`p.printing_id`)} cheapest ORDER BY o.at`.execute(q);
  const { rows: others } = await sql<{ name: string }>`
    SELECT name FROM portfolio.custom_set WHERE user_id = ${owner.userId} AND custom_set_id IS DISTINCT FROM ${from.kind === "customSet" ? from.customSetId : null}::bigint
     ORDER BY created_at, custom_set_id`.execute(q);
  const { name, description } = start;
  return { name, description, cards: cards.map(({ card }) => card), leftOut: Math.max(0, start.cards.length - MAX_CARDS), otherNames: others.map(({ name }) => name) };
}
