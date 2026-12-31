// The products of Yu-Gi-Oh! at Cardmarket: a name and an expansion, without the code and the rarity of the card.
import { readFile, stat } from "node:fs/promises";
import { source } from "../../../http.ts";
import { downloadSingles, singlesPath } from "../../../prices/singles.ts";

export type Product = { idProduct: number; name: string; idExpansion: number; idMetacard: number };

const DAY = 24 * 60 * 60 * 1000;

/** The saved list when it is of the last day, so who confirms and who saves work with the same products. */
export async function readProducts(signal: AbortSignal): Promise<Product[]> {
  const path = singlesPath("yugioh");
  const savedAt = await stat(path).then(({ mtimeMs }) => mtimeMs, () => 0);
  if (Date.now() - savedAt > DAY) await downloadSingles(source({ perSecond: 1, signal }), "yugioh");
  const { products } = JSON.parse(await readFile(path, "utf8")) as { products: Product[] };
  const wrong = products.find(({ idProduct, idExpansion, name }) => !Number.isInteger(idProduct) || !Number.isInteger(idExpansion) || typeof name !== "string");
  if (wrong) throw new Error(`the list of Cardmarket has changed: ${JSON.stringify(wrong)}`);
  return products.map((product) => ({ ...product, name: product.name.replaceAll('""', '"') })); // they double every quotation mark
}
