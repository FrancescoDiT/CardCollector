// The files that the programs find on the disk, invented: the prices of a day and the list of the single cards, in a folder only of this test file.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll } from "vitest";
import type { Game } from "@/jobs/prices/files.ts";
import { db, sql } from "@/server/db.ts";

const folder = await mkdtemp(join(tmpdir(), "prices-"));
process.env.DATA_DIR = folder;
afterAll(() => rm(folder, { recursive: true }));

const { rows: [now] } = await sql<{ today: string }>`SELECT current_date::text AS today`.execute(db);
/** The day of the database, some days ago. */
export const day = (daysAgo = 0) => new Date(Date.parse(now!.today) - daysAgo * 86_400_000).toISOString().slice(0, 10);

const FINISH = { magic: "-foil", yugioh: "-foil", pokemon: "-holo" };
const SIX = ["avg", "low", "trend", "avg1", "avg7", "avg30"];
/** The price of a product, or two of them when the other finish has one too. */
export type Products = Record<number, number | [normal: number | "", other: number | ""]>;

/** Writes the file of a day as ops/prices.py does. `broken` is what can be wrong with it. */
export async function saveDay(game: Game, daysAgo: number, products: Products, broken?: "cut" | "renamed" | "empty") {
  const suffix = FINISH[game];
  const columns = ["idProduct", "idCategory", ...SIX, ...SIX.map((name) => name + suffix)];
  const rows = Object.entries(products).map(([id, prices]) => {
    const [normal, other] = [prices].flat() as (number | "")[];
    const six = (price: number | "" = "") => SIX.map((name) => (name === "trend" ? price : price === "" ? "" : Number(price) + 1));
    return [id, 1, ...six(normal), ...six(other)].join(",");
  });
  const text = [columns.join(",").replace("trend,", broken === "renamed" ? "trending," : "trend,"), ...(broken === "empty" ? [] : rows)].join("\r\n");
  const bytes = gzipSync(`${text}\r\n`);
  await mkdir(join(folder, "prices", day(daysAgo)), { recursive: true });
  await writeFile(join(folder, "prices", day(daysAgo), `${game}.csv.gz`), broken === "cut" ? bytes.subarray(0, bytes.length / 2) : bytes);
}
export const forgetDays = () => rm(join(folder, "prices"), { recursive: true, force: true });

const NUMBER = { magic: 1, yugioh: 3, pokemon: 6 };
/** What Cardmarket answers: only the ids matter. */
export const singles = (ids: number[]) => JSON.stringify({ version: 1, products: ids.map((idProduct) => ({ idProduct, name: `Card ${idProduct}` })) });
export async function saveSingles(game: Game, ids: number[]) {
  await mkdir(join(folder, "sources/cardmarket"), { recursive: true });
  await writeFile(join(folder, "sources/cardmarket", `products_singles_${NUMBER[game]}.json`), singles(ids));
}
export const forgetSingles = () => rm(join(folder, "sources"), { recursive: true, force: true });
