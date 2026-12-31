// The versions of a card, in one order on every screen (WU-43, step 7). `variant` is the name of a row of `catalog.printing_variant` in the query around, for example "v".
import "server-only";
import type { z } from "zod";
import type { PricedVersion, Version } from "@/contracts/cards-in-common.ts";
import { sql } from "../db.ts";
import type { Looks } from "../session.ts";
import type { Subject } from "../subject.ts";
import { amount, priceOf } from "./price.ts";

/** It goes after ORDER BY. A form starts from the first one, so the usual version comes before a stamp or a pattern. */
export const versionOrder = (variant: string) => {
  const of = (column: string) => sql.ref(`${variant}.${column}`);
  return sql`${of("size")} = 'jumbo', ${of("detail")} <> '', array_position('{none,first,unlimited,limited}'::text[], ${of("edition")}),
    array_position('{normal,holo,reverse,foil,etched,lenticular,metal}'::text[], ${of("finish")}), ${of("detail")}, ${of("variant_id")}`;
};

/** The shape `Version` of the contracts. */
export const versionBrief = (variant: string) => {
  const of = (column: string) => sql.ref(`${variant}.${column}`);
  return sql<z.input<typeof Version>>`jsonb_build_object('variantId', ${of("variant_id")}::text, 'finish', ${of("finish")}, 'edition', ${of("edition")},
    'detail', ${of("detail")}, 'size', ${of("size")})`;
};

/** The versions of a row of `catalog.printing`, with the price of today that counts where nobody has chosen a language and a condition. Null when it has none. */
export const pricedVersions = (owner: Subject, viewer: Looks, printing: string) => sql<z.input<typeof PricedVersion>[] | null>`(
  SELECT jsonb_agg(${versionBrief("one_version")} || jsonb_build_object('price', ${amount(viewer, sql`version_price.eur`)}) ORDER BY ${versionOrder("one_version")})
    FROM catalog.printing_variant one_version LEFT JOIN LATERAL ${priceOf(owner, sql`one_version.variant_id`)} version_price ON true
   WHERE one_version.printing_id = ${sql.ref(`${printing}.printing_id`)})`;
