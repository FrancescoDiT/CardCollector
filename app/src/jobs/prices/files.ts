// The prices that the service `prices` saves every day (ops/prices.py), as DATA_DIR/prices/2026-12-25/magic.csv.gz. Here they are only read.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { z } from "zod";
import { Game as GameCode } from "@/contracts/values.ts";

const unzip = promisify(gunzip);

export type Game = z.output<typeof GameCode>;
/** `day` is the one written by Cardmarket in the file, which becomes `captured_on`. */
export type SavedFile = { game: Game; day: string };
/** As the service names it: "2026-12-25/magic". */
export const nameOf = ({ game, day }: SavedFile) => `${day}/${game}`;

const root = () => join(process.env.DATA_DIR!, "prices");

/** Every saved file, the oldest first. None when nothing was ever saved. */
export async function savedFiles(): Promise<SavedFile[]> {
  const there = await readdir(root(), { recursive: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return there.sort().flatMap((path) => {
    const [, day, name] = /^(\d{4}-\d{2}-\d{2})\/(\w+)\.csv\.gz$/.exec(path) ?? [];
    const game = GameCode.safeParse(name);
    return day && game.success ? [{ day, game: game.data }] : [];
  });
}

/** The end of the names of the columns where the price of a version is, or null when Cardmarket has none for it, as for the etched ones. */
export function suffixOf(game: Game, finish: string): string | null {
  if (game === "pokemon") return finish === "reverse" ? "-holo" : ""; // what Cardmarket calls holo there is the reverse
  if (finish === "normal") return "";
  return game === "magic" && finish === "foil" ? "-foil" : null; // of Yu-Gi-Oh! nobody knows what the foil columns mean
}
/** A file without one of these has changed its format, and is not read at all. */
const NEEDED: Record<Game, string[]> = { magic: ["trend", "trend-foil"], pokemon: ["trend", "trend-holo"], yugioh: ["trend"] };
const METRICS = ["low", "avg", "avg1", "avg7", "avg30"];

/** A version and the product that has its price. */
export type Linked = { variantId: string; externalId: string; finish: string };
export type Price = { variantId: string; price: number; metrics: Record<string, number> };

/** An error when the file cannot be read to the end, or is not made as expected. */
export async function readLines({ game, day }: SavedFile): Promise<{ columns: string[]; rows: string[] }> {
  const text = (await unzip(await readFile(join(root(), day, `${game}.csv.gz`)))).toString("utf8"); // the end of the file has its length and its checksum
  const [header, ...rows] = text.trimEnd().split(/\r?\n/);
  const columns = header!.split(",");
  const missing = ["idProduct", ...NEEDED[game]].filter((name) => !columns.includes(name));
  if (missing.length > 0) throw new Error(`the file has no column ${missing.join(", ")}`);
  if (rows.length === 0) throw new Error("the file has no prices");
  return { columns, rows };
}

/** The prices of these versions in that file, only where there is one. */
export async function pricesOf(file: SavedFile, linked: Linked[]): Promise<Price[]> {
  const { game } = file;
  const { columns, rows } = await readLines(file);
  const wanted = Map.groupBy(linked, ({ externalId }) => externalId);
  const id = columns.indexOf("idProduct");
  return rows.flatMap((row) => {
    const values = row.split(",");
    const versions = wanted.get(values[id]!);
    if (!versions) return [];
    /** Zero and empty are the same: no data. */
    const read = (name: string) => {
      const value = Number(values[columns.indexOf(name)] ?? "");
      if (!Number.isFinite(value)) throw new Error(`the product ${values[id]} has "${values[columns.indexOf(name)]}" as ${name}`);
      return Math.round(value * 100) / 100;
    };
    return versions.flatMap(({ variantId, finish }) => {
      const suffix = suffixOf(game, finish);
      const price = suffix === null ? 0 : read(`trend${suffix}`);
      if (price <= 0) return [];
      const metrics = Object.fromEntries(METRICS.map((name) => [name, read(`${name}${suffix}`)] as const).filter(([, value]) => value > 0));
      return [{ variantId, price, metrics }];
    });
  });
}

/** The same for who goes on without a file that cannot be read: its name is added to `leftOut`. */
export async function pricesIfReadable(file: SavedFile, linked: Linked[], leftOut: Set<string>): Promise<Price[]> {
  try {
    return await pricesOf(file, linked);
  } catch {
    leftOut.add(nameOf(file));
    return [];
  }
}

/** The versions that have none of these prices. */
export function without(linked: Linked[], prices: Price[]): Linked[] {
  const found = new Set(prices.map(({ variantId }) => variantId));
  return linked.filter(({ variantId }) => !found.has(variantId));
}
