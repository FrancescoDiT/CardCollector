// The rows of the photos.
import "server-only";
import type { z } from "zod";
import type { Photo } from "@/contracts/photos.ts";
import { sql, type Reader } from "../db.ts";
import type { Subject } from "../subject.ts";

/** The shape `Photo` of the contracts, for a row of `portfolio.holding_photo`. */
export const photoBrief = (photo: string) => sql<z.input<typeof Photo>>`jsonb_build_object(
  'photoId', ${sql.ref(`${photo}.photo_id`)}::text, 'addedAt', to_char(${sql.ref(`${photo}.added_at`)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`;

/** The photos of a person, or only one. */
export async function namesOf(q: Reader, { userId }: Pick<Subject, "userId">, photoId: string | null = null): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`
    SELECT f.file_name AS name FROM portfolio.holding h JOIN portfolio.holding_photo f USING (holding_id)
     WHERE h.user_id = ${userId} AND (${photoId}::bigint IS NULL OR f.photo_id = ${photoId}::bigint)`.execute(q);
  return rows.map(({ name }) => name);
}
