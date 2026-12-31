// The Cardmarket list of the single cards. The files of the prices have boxes and packs too, and a price counts only when its product is in this list.
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { source } from "../http.ts";
import type { Game } from "./files.ts";

/** The number of each game at Cardmarket. */
const NUMBER: Record<Game, number> = { magic: 1, yugioh: 3, pokemon: 6 };
const fileOf = (game: Game) => `products_singles_${NUMBER[game]}.json`;
export const singlesPath = (game: Game) => join(process.env.DATA_DIR!, "sources/cardmarket", fileOf(game));

async function read(path: string): Promise<Set<string>> {
  const { products } = JSON.parse(await readFile(path, "utf8")) as { products?: { idProduct?: number }[] };
  if (!Array.isArray(products) || products.length === 0 || !products.every(({ idProduct }) => Number.isInteger(idProduct))) throw new Error(`${path} is not a list of products`);
  return new Set(products.map(({ idProduct }) => String(idProduct)));
}

/** Downloads the list again. The one that is there stays until the new one is whole and has been read. */
export async function downloadSingles(from: ReturnType<typeof source>, game: Game): Promise<Set<string>> {
  const fresh = `${singlesPath(game)}.new`;
  try {
    await from.save(`https://downloads.s3.cardmarket.com/productCatalog/productList/${fileOf(game)}`, fresh);
    const singles = await read(fresh);
    await rename(fresh, singlesPath(game));
    return singles;
  } finally {
    await rm(fresh, { force: true });
  }
}

/** The ids of the saved list, or null without a list that can be read. */
export const savedSingles = (game: Game): Promise<Set<string> | null> => read(singlesPath(game)).catch(() => null);
