// What a card is, its versions, and what the person has asked for it (WU-46, step 1).
import "server-only";
import type { z } from "zod";
import type { head } from "@/contracts/card-page.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { otherName } from "../sql/name.ts";
import { pictureLanguages, printingBrief } from "../sql/printing.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { wishesOf } from "../wishes/add-and-remove.ts";
import { alertsOf } from "../wishes/alerts.ts";
import { factsOf, type Attributes } from "./facts.ts";

type Head = z.input<typeof head.output>;
type Row = Pick<Head, "printing" | "otherName" | "pictures" | "artist"> & { type: string | null; attributes: Attributes; versions: Omit<Head["versions"][number], "alert">[] | null };

/** Null when the card does not exist, or has no version yet: nobody can have it, and no list has it. */
export async function headOf(owner: Subject, viewer: Looks, printingId: string): Promise<Head | null> {
  const [{ rows: [card] }, alerts, wishes] = await Promise.all([
    sql<Row>`
      SELECT ${printingBrief(viewer, "p")} AS printing, ${otherName(viewer, "c")} AS "otherName", ${pictureLanguages("p")} AS pictures, p.artist, c.type_line AS type, c.attributes,
             (SELECT jsonb_agg(${versionBrief("v")} || jsonb_build_object('copies', (
                       SELECT coalesce(sum(h.quantity), 0) FROM portfolio.holding h WHERE h.user_id = ${owner.userId} AND h.variant_id = v.variant_id)) ORDER BY ${versionOrder("v")})
                FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id) AS versions
        FROM catalog.printing p JOIN catalog.card c USING (card_id) WHERE p.printing_id = ${printingId}`.execute(db),
    alertsOf(db, owner, sql`SELECT variant_id FROM catalog.printing_variant WHERE printing_id = ${printingId}`),
    wishesOf(db, owner, sql`SELECT ${printingId}::bigint`),
  ]);
  if (!card?.versions) return null;
  const { type, attributes, versions, ...rest } = card;
  const states = new Map(alerts.map(({ variantId, state }) => [variantId, state]));
  return {
    ...rest,
    facts: factsOf(rest.printing.game, type, attributes),
    versions: versions.map((version) => ({ ...version, alert: states.get(version.variantId) ?? null })),
    firstVersion: (versions.find(({ copies }) => copies > 0) ?? versions[0]!).variantId,
    wishes: wishes.length,
  };
}
