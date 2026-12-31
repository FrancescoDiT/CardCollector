import "server-only";
import { picture } from "@/contracts/photos.ts";
import { db } from "../db.ts";
import { line } from "../operation.ts";
import type { Subject } from "../subject.ts";
import { contentOf } from "./files.ts";
import { namesOf } from "./rows.ts";
import type { Size } from "./sizes.ts";

/**
 * A photo of this person, as JPEG, for its owner and for the panel of the deleted users (WU-53). `version` is its name for the browser, and there are no bytes when `known`, what the
 * browser has kept, is the same one. Null when they have no such photo, or when its file is gone.
 */
export async function photoFile(owner: Subject, { photoId, size }: { photoId: string; size: Size }, known: string | null = null): Promise<{ version: string; bytes: Buffer<ArrayBuffer> | null } | null> {
  const [name] = await namesOf(db, owner, photoId);
  if (name === undefined) return null;
  const version = `"${photoId}-${size}"`;
  if (known?.includes(version)) return { version, bytes: null };
  const bytes = await contentOf(name, size);
  if (!bytes) line({ operation: picture.name, result: "a photo without its file", photoId });
  return bytes && { version, bytes };
}
