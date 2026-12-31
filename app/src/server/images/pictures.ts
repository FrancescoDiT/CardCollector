// The pictures on our disk, in `DATA_DIR/images`. Each one is copied from its source once and in all its sizes, by who looks at it first or in the
// background (fill.ts). They can all be made again, so the folder can be emptied at any moment.
import "server-only";
import { createHash } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { sizesOf, type Kind, type Size } from "./sizes.ts";
import { ask, sourceOf } from "./sources.ts";

/** A picture of a source. Its name on the disk comes from its address, so the cards with the same picture share its files, and a new address is a new picture. */
export type Picture = { address: string; source: string; kind: Kind; name: string };

/** From an address of the catalogue. Null when it is not of a source: such a picture does not exist, and nobody is asked. */
export function pictureAt(address: string, kind: Kind): Picture | null {
  const source = sourceOf(address);
  return source === null ? null : { address, source, kind, name: createHash("sha256").update(address).digest("hex").slice(0, 32) };
}
/** TCGdex gives an address without its end (https://tcgdex.dev/assets). Some symbols are there only as PNG, and none only as WebP. */
const askedAt = ({ address, source, kind }: Picture) => (source === "tcgdex" ? `${address}${kind === "card" ? "/high.webp" : ".png"}` : address);

// ---------- the files ----------

/** The volume of the images. The mark is for the build: without it, every file of ours with "images" in its path went into the Docker image (tried). */
export const folder = () => join(/* turbopackIgnore: true */ process.env.DATA_DIR!, "images");
/** The end of each file of a picture: a size, what the source has sent, or an empty file that remembers that the source has no such picture. */
type End = `-${Size}.webp` | ".original" | ".none";
const pathOf = ({ name }: Picture, end: End) => join(folder(), name.slice(0, 2), `${name}${end}`);

const missing = (error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return null;
  throw error;
};
const contentOf = (path: string) => readFile(path).catch(missing);

/** A file has its name only when it is whole. `flush`, because after a power cut there were files with their name and nothing inside. */
async function write(path: string, bytes: Uint8Array) {
  const partial = `${path}.partial`;
  try {
    await mkdir(dirname(path)).catch((error: NodeJS.ErrnoException) => { if (error.code !== "EEXIST") throw error; }); // without the volume itself this is an error
    await writeFile(partial, bytes, { flush: true });
    await rename(partial, path);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

const WEEK = 7 * 86_400_000;
/** The source has said this week that the picture does not exist. */
const isNowhere = async (picture: Picture) => Date.now() - ((await stat(pathOf(picture, ".none")).catch(missing))?.mtimeMs ?? 0) < WEEK;
/** There is nothing to copy. The original is written after its sizes, so where it is they are too. */
export const isDone = async (picture: Picture) => (await stat(pathOf(picture, ".original")).catch(missing)) !== null || (await isNowhere(picture));

/** Writes the files that are missing or different, the original last. False when there was none. */
async function save(picture: Picture, sizes: ReadonlyMap<Size, Buffer>, original: Buffer): Promise<boolean> {
  let written = false;
  for (const [end, bytes] of [...[...sizes].map(([size, made]) => [`-${size}.webp`, made] as const), [".original", original] as const]) {
    const path = pathOf(picture, end);
    if ((await contentOf(path))?.equals(bytes)) continue;
    await write(path, bytes);
    written = true;
  }
  return written;
}

// ---------- copying ----------

/** What a copy ended with: the picture is here, as before or with something new. Or it does not exist, or its source did not answer well, or is left alone and was not asked. */
export type Outcome = "same" | "changed" | "none" | "failed" | "closed";

type Copy = { work: Promise<Outcome>; again: boolean };
// On `globalThis`, because the start of the app and its routes have a copy each of this file: the background and a visit would download the same picture twice.
const kept = globalThis as typeof globalThis & { pictureCopies?: Map<string, Copy>; pictureVisits?: { waiting: number } };
const copies = (kept.pictureCopies ??= new Map());
/** The people who wait for a picture that is not here yet. The background stands still meanwhile. */
export const visits = (kept.pictureVisits ??= { waiting: 0 });

async function fromSource(picture: Picture): Promise<Outcome> {
  const found = await ask(askedAt(picture), async (bytes) => ({ original: bytes, sizes: await sizesOf(bytes, picture.kind) }));
  if (found === "none" && !(await isDone(picture))) await write(pathOf(picture, ".none"), new Uint8Array());
  if (typeof found === "string") return found;
  const written = await save(picture, found.sizes, found.original);
  await rm(pathOf(picture, ".none"), { force: true });
  return written ? "changed" : "same";
}

/** A size that is missing is made from the original, and only without it the source is asked. */
async function fromHere(picture: Picture): Promise<Outcome> {
  const original = await contentOf(pathOf(picture, ".original"));
  const sizes = original && (await sizesOf(original, picture.kind).catch(() => null));
  if (sizes) return (await save(picture, sizes, original)) ? "changed" : "same";
  return (await isNowhere(picture)) ? "none" : fromSource(picture);
}

/**
 * Brings a picture on the disk in all its sizes. Who asks for one that is already on its way waits for that one, and it arrives also when nobody waits any more.
 * With `again` the source is asked in any case. When it does not answer well, or has no picture any more, the files that are here stay.
 */
export function copy(picture: Picture, again = false): Promise<Outcome> {
  const key = `${picture.kind} ${picture.name}`;
  const before = copies.get(key);
  if (before && (before.again || !again)) return before.work;
  const work = (async () => {
    await before?.work.catch(() => {});
    return again ? fromSource(picture) : fromHere(picture);
  })();
  const mine: Copy = { work, again };
  copies.set(key, mine);
  const end = () => void (copies.get(key) === mine && copies.delete(key));
  work.then(end, end);
  return work;
}

// ---------- showing ----------

/** A file, with the name of this version of it. Without its bytes when `known`, what the browser has kept, is the same version. */
export type Shown = { version: string; bytes: Buffer<ArrayBuffer> | null };

async function readShown(path: string, known: string | null): Promise<Shown | null> {
  const file = await open(path).catch(missing);
  if (!file) return null;
  try {
    const version = `"${basename(path, ".webp")}-${Math.round((await file.stat()).mtimeMs).toString(36)}"`;
    return { version, bytes: known?.includes(version) ? null : ((await file.readFile()) as Buffer<ArrayBuffer>) };
  } finally {
    await file.close();
  }
}

/** One size of a picture, which is copied now when it is not here yet. */
export async function show(picture: Picture, size: Size, known: string | null): Promise<Shown | "none" | "failed" | "closed"> {
  const path = pathOf(picture, `-${size}.webp`);
  const here = await readShown(path, known);
  if (here) return here;
  visits.waiting++;
  const outcome = await copy(picture).finally(() => visits.waiting--);
  if (outcome !== "same" && outcome !== "changed") return outcome;
  const copied = await readShown(path, known);
  if (!copied) throw new Error("a picture went away right after its copy");
  return copied;
}
