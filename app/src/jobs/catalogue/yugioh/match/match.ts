// The command `match`: the prices of Yu-Gi-Oh! need a person, because Cardmarket says neither the code nor the rarity of its products (WU-12).
import { text } from "node:stream/consumers";
import { db } from "@/server/db.ts";
import { inTurn, wrong, type Command } from "../../../command.ts";
import type { Context } from "../../../context.ts";
import { reasonOf, recordEnded, refreshSearch, type Stats } from "../../../record.ts";
import { listOf, readChoices, type Choice } from "./list.ts";
import { bestExpansions, compare, findSet, printingsOf, type CardSet, type Matching } from "./matching.ts";
import { lastTrends } from "./prices.ts";
import { readProducts } from "./products.ts";
import { save } from "./save.ts";

const HOW = "match list <set>, match list <set> <expansion>, or match save <set> <expansion>. The set is its English name between quotes, or the number in the address of its page, and the expansion is a number of Cardmarket";

/** `match list <set> [expansion]`. What it prints is the file, so a problem is said elsewhere. */
async function list(set: CardSet, expansion: string | undefined, stop: AbortSignal): Promise<number> {
  try {
    const products = await readProducts(stop);
    if (expansion !== undefined) {
      const file = listOf(await compare(db, set, expansion, products));
      await new Promise((done) => process.stdout.write(file, done)); // the program ends at once, and a long list could be cut
    } else {
      const printings = await printingsOf(db, set);
      const cards = new Set(printings.map(({ card }) => card)).size;
      console.log(`${set.name}: ${cards} cards, ${printings.length} printings\nexpansion  its cards in the set  products`);
      for (const { id, cards: found, products: all } of bestExpansions(products, printings)) console.log(`${String(id).padEnd(11)}${String(found).padEnd(22)}${all}`);
    }
    return 0;
  } catch (error) {
    console.error(reasonOf(error));
    return 1;
  }
}

/** The numbers that say if the method is good enough for the other sets (step 9). */
function numbersOf({ products, printings, sure }: Matching, choices: readonly Choice[]): Stats {
  const linked = new Set([...sure.keys(), ...choices.map(({ product }) => product)]);
  const notMatched = products.filter((one) => !linked.has(one)).map(({ idProduct, name }) => `${idProduct} ${name}`);
  return { products: products.length, by_themselves: sure.size, by_hand: choices.length, not_matched: notMatched, printings: printings.length };
}

async function pricesOf(matching: Matching): Promise<Stats> {
  const prices = await lastTrends();
  const ids = new Set(matching.linked.map(({ externalId }) => externalId));
  if (!prices) return { prices_of: null };
  return { prices_of: prices.day, linked_in_prices: [...ids].filter((id) => prices.trends.has(id)).length, linked_with_trend: [...ids].filter((id) => prices.trends.get(id)! > 0).length };
}

/** `match save <set> <expansion>`. It waits for a person, so its row is written at the end and already closed. */
async function saveList(context: Context, set: CardSet, expansion: string, file: string): Promise<void> {
  const what = { job: "cards", source: "cardmarket" } as const;
  const stats: Stats = { set: set.name, expansion };
  const problems: string[] = [];
  try {
    const products = await readProducts(context.signal);
    const matching = await compare(context.db, set, expansion, products);
    const choices = readChoices(file, matching);
    const { linksChanged, pictures, filesLeftOut } = await save(context, set, expansion, matching, choices);
    const after = await compare(context.db, set, expansion, products);
    const withProduct = new Set(after.linked.map(({ printingId }) => printingId));
    Object.assign(stats, numbersOf(after, choices), {
      links_changed: linksChanged, pictures, files_left_out: filesLeftOut,
      printings_without_product: after.printings.filter(({ printingId }) => !withProduct.has(printingId)).map(({ code, card, rarity }) => `${code} ${card}, ${rarity}`),
    });
    if (pictures > 0) await refreshSearch(context, { stats, partial: (reason) => void problems.push(reason) });
    // The links are saved, so a file of prices that cannot be read does not make the work fail.
    await pricesOf(after).then((numbers) => Object.assign(stats, numbers), (error: unknown) => problems.push(reasonOf(error)));
  } catch (error) {
    context.failed = true;
    console.error(reasonOf(error));
    return recordEnded(context.db, what, { status: "failed", error: reasonOf(error) }, stats);
  }
  await recordEnded(context.db, what, problems.length > 0 ? { status: "partial", error: problems.join("; ") } : { status: "ok", error: null }, stats);
}

export const match: Command = async ([what, name, expansion, ...more], stop) => {
  const isSave = what === "save";
  if ((!isSave && what !== "list") || !name || more.length > 0 || (expansion === undefined ? isSave : !/^\d+$/.test(expansion))) return wrong(HOW);
  const set = await findSet(db, name);
  if (!set) return wrong(`Unknown set: ${name}`);
  if (!isSave) return list(set, expansion, stop);
  const file = await text(process.stdin); // before the lock: a person can take their time
  return inTurn(stop, (context) => saveList(context, set, expansion!, file));
};
