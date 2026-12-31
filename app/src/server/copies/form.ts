// What the forms that add copies of a card have in common: the card, its versions with the price of today, the collections that take it (WU-45, step 1).
import "server-only";
import type { z } from "zod";
import type { form } from "@/contracts/copies.ts";
import { takenBy } from "../collections/choose.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { otherName } from "../sql/name.ts";
import { pictureLanguages, printingBrief } from "../sql/printing.ts";
import { pricedVersions } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Form = Omit<z.input<typeof form.output>, "start">;

/** Null when the card does not exist, or has no version yet: nobody can register it. */
export async function formOf(owner: Subject, viewer: Looks, printingId: string): Promise<Form | null> {
  const [{ rows: [card] }, collections] = await Promise.all([
    sql<Omit<Form, "collections" | "versions"> & { versions: Form["versions"] | null }>`
      SELECT ${printingBrief(viewer, "p")} AS printing, ${otherName(viewer, "c")} AS "otherName", ${pictureLanguages("p")} AS pictures,
             (SELECT coalesce(sum(h.quantity), 0)::int FROM portfolio.holding h
               WHERE h.user_id = ${owner.userId} AND h.variant_id = ANY (ARRAY(SELECT v.variant_id FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id))) AS owned,
             ${pricedVersions(owner, viewer, "p")} AS versions
        FROM catalog.printing p JOIN catalog.card c USING (card_id) WHERE p.printing_id = ${printingId}`.execute(db),
    takenBy(owner, viewer, printingId),
  ]);
  return card?.versions ? { ...card, versions: card.versions, collections } : null;
}
