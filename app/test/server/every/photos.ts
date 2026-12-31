import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import * as photos from "@/server/photos/photos.ts";
import { tablesOf } from "../tables.ts";
import { samples, type Things } from "../every.ts";
import "./images.ts"; // it makes a folder of its own for the files

const folder = join(process.env.DATA_DIR!, "photos");
await mkdir(join(folder, "small"), { recursive: true });
const blue = new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: "#2f4d7d" } }).jpeg().toBuffer());

/** The photos of test/database/people.ts are only rows. */
export async function withFiles({ who, PhotoId }: Things) {
  const { holding_photo: rows } = await tablesOf(who);
  for (const { file_name: name } of rows!) await writeFile(join(folder, name as string), blue);
  return PhotoId;
}

export default samples(photos, {
  add: { inputs: ({ HoldingId: [first] }) => [{ holdingId: first, uploadId: "0b6f1c1e-6a53-4f0b-9f5e-3f1f0d9a7c11" }], body: () => blue },
  picture: { inputs: async (mine) => (await withFiles(mine)).flatMap((photoId) => [{ photoId, size: "small" as const }, { photoId, size: "large" as const }]) },
  remove: { inputs: async (mine) => (await withFiles(mine)).map((photoId) => ({ photoId })) },
  space: { inputs: async (mine) => (await withFiles(mine), [{}]) },
});
