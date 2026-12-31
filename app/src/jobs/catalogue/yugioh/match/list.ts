// The list that goes to the person who confirms, and what it says when it comes back (WU-12, step 6).
import { fromCsv, toCsv } from "./csv.ts";
import type { Matching, Printing } from "./matching.ts";
import type { Product } from "./products.ts";

const COLUMNS = ["choice", "idProduct", "name", "idMetacard", "printing_id", "code", "rarity", "art_key"] as const;

export function listOf({ others }: Matching): string {
  const rows = others.flatMap(({ product: { idProduct, name, idMetacard }, options, now }) => {
    const ofProduct = [String(idProduct), name, String(idMetacard)];
    if (options.length === 0) return [["", ...ofProduct, "", "", "", ""]];
    return options.map(({ printingId, code, rarity, art }) => [printingId === now ? "x" : "", ...ofProduct, printingId, code, rarity, art]);
  });
  return toCsv(COLUMNS, rows);
}

/** `art` is the picture that the printing has to have. */
export type Choice = { product: Product; printing: Printing; art: string };

/** Two printings of these have the same code, and only the picture tells them apart. */
export const samePlace = (a: Printing, b: Printing) => a.cardId === b.cardId && a.code === b.code && a.rarityId === b.rarityId;

/** What the person has chosen. When something is wrong the error names every row, and nothing can be saved. */
export function readChoices(file: string, { others, sure, printings }: Matching): Choice[] {
  const rows = fromCsv(file);
  const missing = COLUMNS.filter((name) => !["name", "idMetacard", "code", "rarity"].includes(name) && rows[0] && !(name in rows[0].values));
  if (missing.length > 0) throw new Error(`the list has no column ${missing.join(", ")}`);

  const problems: string[] = [];
  const choices: (Choice & { line: number })[] = [];
  const products = new Map(others.map(({ product }) => [String(product.idProduct), product]));
  const byId = new Map(printings.map((one) => [one.printingId, one]));
  const seen = new Set<Product>();
  for (const { line, values: { choice = "", idProduct = "", printing_id: printingId = "", art_key: art = "" } } of rows) {
    const wrong = (reason: string) => void problems.push(`row ${line}: ${reason}`);
    const product = products.get(idProduct);
    const printing = byId.get(printingId);
    const isChosen = choice.toLowerCase() === "x";
    if (product) seen.add(product);
    if (!product) wrong(`the product ${idProduct || "without a number"} is not one of this list`);
    else if (choice && !isChosen) wrong(`"${choice}" is not a choice, write x or nothing`);
    else if (printingId && !printing) wrong(`the printing ${printingId} is not of this set`);
    else if (isChosen && !printing) wrong("an x without a printing");
    else if (isChosen) {
      const other = choices.find((one) => one.product === product);
      if (other) wrong(`the product ${idProduct} has an x in the row ${other.line} too`);
      else choices.push({ line, product, printing: printing!, art: art || printing!.art });
    }
  }
  for (const [id, product] of products) if (!seen.has(product)) problems.push(`the product ${id}, ${product.name}, has no row`);
  for (const [i, one] of choices.entries()) {
    const wrong = (reason: string) => void problems.push(`row ${one.line}: ${reason}`);
    const bySelf = [...sure].find(([, printing]) => samePlace(printing, one.printing));
    if (bySelf) wrong(`the printing ${one.printing.printingId} has already the product ${bySelf[0].idProduct}, which has its name`);
    const other = choices.slice(0, i).find((before) => samePlace(before.printing, one.printing) && (before.art === one.art || !before.art || !one.art));
    if (other) wrong(`the same printing as the row ${other.line}, without two different art_key`);
  }
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return choices;
}
