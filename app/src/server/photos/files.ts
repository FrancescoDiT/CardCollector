// The files of the photos, in `DATA_DIR/photos` and its folders `small` and `deleted/<day>`. A file can be without a row for a while, a row is never without its file (WU-46, step 13).
import "server-only";
import { randomUUID } from "node:crypto";
import { access, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { smallFrom, type Size } from "./sizes.ts";

/** The mark is for the build: without it, every file of ours with "photos" in its path would go in the Docker image. */
const folder = (...path: string[]) => join(/* turbopackIgnore: true */ process.env.DATA_DIR!, "photos", ...path);
const pathOf = (name: string, size: Size) => (size === "large" ? folder(name) : folder("small", name));

const ifMissing = <T>(value: T) => (error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return value;
  throw error;
};
const isThere = (path: string) => access(path).then(() => true, ifMissing(false));

/** A new name is safe from a power cut only when its folder is written too. */
async function sync(...folders: string[]) {
  for (const path of folders) {
    const opened = await open(path);
    await opened.sync().finally(() => opened.close());
  }
}

// ---------- a new photo ----------

const partial = () => folder("small", `${randomUUID()}.partial`);

/** Writes the two sizes under names that only this request knows. `keep` gives them the name of the photo, and `end` takes away what is left, and never a file that has that name. */
export async function writeNew(sizes: Record<Size, Buffer>) {
  const paths = { large: partial(), small: partial() };
  const end = async () => void (await Promise.all(Object.values(paths).map((path) => rm(path, { force: true }))));
  try {
    // One after the other: when one is refused, the other is not still on its way to the disk.
    for (const size of ["large", "small"] as const) await writeFile(paths[size], sizes[size], { flush: true });
  } catch (error) {
    await end();
    throw error;
  }
  const keep = async (name: string) => {
    await rename(paths.small, pathOf(name, "small"));
    await rename(paths.large, pathOf(name, "large"));
    await sync(folder("small"), folder());
  };
  return { keep, end };
}

// ---------- showing ----------

/** The small one is made again when it is missing. Null without the large one. */
export async function contentOf(name: string, size: Size): Promise<Buffer<ArrayBuffer> | null> {
  const found = await readFile(pathOf(name, size)).catch(ifMissing(null));
  if (found || size === "large") return found;
  const large = await contentOf(name, "large");
  if (!large) return null;
  const small = await smallFrom(large);
  const path = partial();
  try {
    await writeFile(path, small, { flush: true });
    await rename(path, pathOf(name, "small"));
  } finally {
    await rm(path, { force: true });
  }
  return small as Buffer<ArrayBuffer>;
}

const bothOf = (names: readonly string[]) => names.flatMap((name) => [pathOf(name, "large"), pathOf(name, "small")]);

/** The same work on many files, sixteen at a time. */
async function onEach<T>(paths: readonly string[], work: (path: string) => Promise<T>): Promise<T[]> {
  const done: T[] = [];
  for (let i = 0; i < paths.length; i += 16) done.push(...(await Promise.all(paths.slice(i, i + 16).map(work))));
  return done;
}

/** How much both sizes of all these photos take on the disk. */
export async function bytesOf(names: readonly string[]): Promise<number> {
  const sizes = await onEach(bothOf(names), (path) => stat(path).then(({ size }) => size, ifMissing(0)));
  return sizes.reduce((sum, size) => sum + size, 0);
}

// ---------- a deleted photo ----------

/** The large file waits there until it cannot come back any more. The small one can be made again. */
export async function moveAway(name: string, day: string) {
  await mkdir(folder("deleted", day), { recursive: true });
  await rename(pathOf(name, "large"), folder("deleted", day, name)).catch(ifMissing(undefined));
  await rm(pathOf(name, "small"), { force: true });
}

/** Where the large file is now: in its place, or in the last day with it. Null when it is nowhere. `back` puts it in its place. */
export async function findAgain(name: string): Promise<{ back: () => Promise<void> } | null> {
  if (await isThere(pathOf(name, "large"))) return { back: async () => {} };
  const days = await readdir(folder("deleted")).catch(ifMissing<string[]>([]));
  for (const day of days.filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort().reverse()) {
    const path = folder("deleted", day, name);
    if (!(await isThere(path))) continue;
    return {
      back: async () => {
        await rename(path, pathOf(name, "large"));
        await sync(folder());
      },
    };
  }
  return null;
}

// ---------- an erased account ----------

/** Both sizes at once and for good, because nobody can take it back. A file that the disk keeps does not stop the others. */
export async function eraseFiles(names: readonly string[]) {
  const kept = (await onEach(bothOf(names), (path) => rm(path, { force: true }).then(() => null, String))).filter((reason) => reason !== null);
  if (kept.length > 0) throw new Error(`${kept.length} files of photos are still there. The first one: ${kept[0]}`);
}
