import "server-only";
import * as contracts from "@/contracts/photos.ts";
import { missing } from "../collections/taken-back.ts";
import { db, sql, type Reader } from "../db.ts";
import { defineFile, defineReading, defineWriting, withLock } from "../operation.ts";
import type { Viewer } from "../session.ts";
import { bytesOf, findAgain, moveAway, writeNew } from "./files.ts";
import { namesOf, photoBrief } from "./rows.ts";
import { photoFile } from "./shown.ts";
import { sizesOf } from "./sizes.ts";

/** Whether a photo can come in. `saved` is the one that this upload has already made, and `photos` how many the kind of copy has. Without a row it is not of this person. */
async function stateOf(q: Reader, { userId }: Viewer, holdingId: string, name: string) {
  const { rows: [state] } = await sql<{ saved: Photo | null; photos: number }>`
    SELECT (SELECT ${photoBrief("f")} FROM portfolio.holding_photo f WHERE f.file_name = ${name}) AS saved,
           (SELECT count(*)::int FROM portfolio.holding_photo f WHERE f.holding_id = h.holding_id) AS photos
      FROM portfolio.holding h WHERE h.holding_id = ${holdingId} AND h.user_id = ${userId}`.execute(q);
  return state;
}
type Photo = Awaited<ReturnType<ReturnType<typeof photoBrief>["execute"]>>["rows"][number];

export const add = defineFile(contracts.add, async ({ viewer, refuse, body }, { holdingId, uploadId }) => {
  // The person is in the name, so nobody can write over the photo of another one.
  const name = `${viewer.userId}-${uploadId.toLowerCase()}.jpg`;
  /** The photo that is already saved, or null when there is room for this one. */
  const savedOr = async (q: Reader) => {
    const { saved, photos } = (await stateOf(q, viewer, holdingId, name)) ?? refuse("notFound");
    return saved ?? (photos < contracts.MAX_PHOTOS ? null : refuse("tooManyPhotos", { limit: contracts.MAX_PHOTOS }));
  };
  const already = await savedOr(db);
  if (already) return { photo: already };

  const sizes = (await sizesOf(await body())) ?? refuse("notAPicture");
  const files = await writeNew(sizes);
  try {
    // Only now the lock, so a slow telephone does not hold the other changes. The same photo can have arrived meanwhile.
    return await withLock(contracts.add.name, viewer, async (trx) => {
      const saved = await savedOr(trx);
      if (saved) return { photo: saved };
      const { rows: [row] } = await sql<{ photo: Photo }>`
        INSERT INTO portfolio.holding_photo AS f (holding_id, file_name) VALUES (${holdingId}, ${name}) RETURNING ${photoBrief("f")} AS photo`.execute(trx);
      await files.keep(name); // the last thing before the commit
      return { photo: row!.photo };
    });
  } finally {
    await files.end();
  }
});

export const picture = defineFile(contracts.picture, async ({ subject, headers, refuse }, input) => {
  const { version, bytes } = (await photoFile(subject, input, headers.get("if-none-match"))) ?? refuse("notFound");
  // The browser asks every time, so after a sign out the photo is not shown any more.
  const about = { "Cache-Control": "private, no-cache", ETag: version };
  return bytes ? new Response(bytes, { headers: { ...about, "Content-Type": "image/jpeg" } }) : new Response(null, { status: 304, headers: about });
});

type Row = { photo_id: number; holding_id: number; file_name: string; added_at: string };

/** After the commit. An undo can have arrived meanwhile from another device, so the file moves only when it still has no row. Without the lock it stays, and the daily job finds it. */
const putAside = (viewer: Viewer, name: string) =>
  withLock(contracts.remove.name, viewer, async (trx) => {
    const { rows: [now] } = await sql<{ day: string; used: boolean }>`
      SELECT current_date::text AS day, EXISTS (SELECT 1 FROM portfolio.holding_photo WHERE file_name = ${name}) AS used`.execute(trx);
    if (!now!.used) await moveAway(name, now!.day);
  });

export const remove = defineWriting(
  contracts.remove,
  async ({ viewer, trx, after, refuse }, { photoId }) => {
    const { rows: [photo] } = await sql<{ row: Row }>`
      DELETE FROM portfolio.holding_photo f USING portfolio.holding h
       WHERE f.photo_id = ${photoId} AND h.holding_id = f.holding_id AND h.user_id = ${viewer.userId} RETURNING to_jsonb(f) AS row`.execute(trx);
    const { row } = photo ?? refuse("notFound");
    after(() => putAside(viewer, row.file_name));
    return { data: {}, before: { row } };
  },
  {
    // It comes back with its own id, also as the seventh one: an undo gives back what was there.
    undo: async ({ trx, before: { row }, refuse }) => {
      const file = (await findAgain(row.file_name)) ?? refuse("undoRefused", missing);
      // The same photo can have been sent again after the deletion. Then it is already there, with its file.
      await sql`
        INSERT INTO portfolio.holding_photo OVERRIDING SYSTEM VALUE
        SELECT * FROM jsonb_populate_record(NULL::portfolio.holding_photo, ${JSON.stringify(row)}::jsonb) ON CONFLICT (file_name) DO NOTHING`.execute(trx);
      await file.back();
    },
    // An import has joined this card with another one.
    explainUndo: { holding_photo_holding_id_fkey: ({ refuse }) => refuse("undoRefused", missing) },
  },
);

export const space = defineReading(contracts.space, async ({ subject }) => {
  const names = await namesOf(db, subject);
  return { photos: names.length, bytes: await bytesOf(names) };
});
