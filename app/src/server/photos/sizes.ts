// The two sizes of a photo, always JPEG. They are new pictures, so the position, the model and the day of the telephone are not in them (WU-46, step 10).
import "server-only";
import sharp, { type Sharp } from "sharp";
import { PHOTO_SIDES, type PhotoSize } from "@/contracts/photos.ts";
import type { z } from "zod";
import { openHeic } from "./heic.ts";

export type Size = z.output<typeof PhotoSize>;

/** `truncated` refuses half a file. The usual setting also refuses the JPEG of some telephones, for a wrong number in the last header. */
const OPEN = { limitInputPixels: 64_000_000, failOn: "truncated" } as const;
const QUALITY: Readonly<Record<Size, number>> = { small: 78, large: 82 };

const sized = (picture: Sharp, size: Size): Promise<Buffer> =>
  picture.resize({ width: PHOTO_SIDES[size], height: PHOTO_SIDES[size], fit: "inside", withoutEnlargement: true }).jpeg({ quality: QUALITY[size] }).toBuffer();
export const smallFrom = (large: Buffer) => sized(sharp(large), "small");

const startsWith = (bytes: Buffer, at: number, text: string) => bytes.subarray(at, at + text.length).equals(Buffer.from(text, "latin1"));
const HEIC = ["heic", "heix", "hevc", "hevx"];
/** What the first bytes say. The name of a file and the type that the browser sends say nothing that can be trusted. */
function typeOf(bytes: Buffer): "heic" | "usual" | null {
  if (startsWith(bytes, 0, "\xff\xd8\xff") || startsWith(bytes, 0, "\x89PNG\r\n\x1a\n") || (startsWith(bytes, 0, "RIFF") && startsWith(bytes, 8, "WEBP"))) return "usual";
  // The first brand can be the one of every HEIF, and then the others say how the picture is packed. AVIF has other ones.
  if (!startsWith(bytes, 4, "ftyp")) return null;
  const brands = bytes.toString("latin1", 8, Math.min(bytes.readUInt32BE(0), 128)).match(/.{4}/gs) ?? [];
  return brands.some((brand) => HEIC.includes(brand)) ? "heic" : null;
}

async function opened(bytes: Buffer): Promise<Sharp | null> {
  const type = typeOf(bytes);
  if (type === null) return null;
  if (type === "usual") return sharp(bytes, OPEN).autoOrient();
  // sharp cannot open it, but it says which of its pictures is the photo, and refuses too many pixels before the memory is taken.
  const { pagePrimary = 0 } = await sharp(bytes, OPEN).metadata();
  const { data, width, height } = await openHeic(bytes, pagePrimary); // already upright
  return sharp(data, { raw: { width, height, channels: 4 } });
}

async function made({ buffer, byteOffset, byteLength }: Uint8Array<ArrayBuffer>): Promise<Record<Size, Buffer> | null> {
  try {
    const picture = await opened(Buffer.from(buffer, byteOffset, byteLength));
    if (!picture) return null;
    const large = await sized(picture.flatten({ background: "#fff" }), "large");
    return { large, small: await smallFrom(large) };
  } catch {
    return null;
  }
}

// On `globalThis`, because more than one copy of this file can be in the program.
const kept = globalThis as typeof globalThis & { lastPhoto?: Promise<unknown> };

/** Null when the bytes are not a whole picture that can be opened. One at a time for the whole program: four PNG of 750 KB, opened together, took 2.2 GB (tried). */
export function sizesOf(bytes: Uint8Array<ArrayBuffer>): Promise<Record<Size, Buffer> | null> {
  const mine = (kept.lastPhoto ?? Promise.resolve()).then(() => made(bytes));
  kept.lastPhoto = mine;
  return mine;
}
