// The command `match`, from the best expansions to the links that a person has confirmed (WU-12).
import { mkdir, readFile, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { match as command } from "@/jobs/catalogue/yugioh/match/match.ts";
import { alone } from "@/jobs/context.ts";
import { program } from "@/jobs/program.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner, withoutCards } from "../../../server/cards.ts";
import { everything } from "../everything.ts";
import { answer, importAnswers, own, printings, running } from "./answers.ts";
import { day, saveDay } from "../../prices/saved.ts"; // the last one, because its folder is the one of the files

const say = vi.spyOn(console, "log").mockImplementation(() => {});
const complain = vi.spyOn(console, "error").mockImplementation(() => {});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const [ALPHA, UR, CR] = ["Alpha", "Ultra Rare", "Collector's Rare"];
const CATALOGUE = {
  sets: [{ set_name: ALPHA, set_code: "ALP", num_of_cards: 1, tcg_date: "2022-01-27" }, { set_name: "Reissue", set_code: "REI", num_of_cards: 1 }],
  cards: [
    { id: 1, name: "Alone", printings: [[ALPHA, "ALP-EN001", UR], ["Reissue", "REI-EN001", UR]] as [string, string, string][] },
    { id: 2, name: "Twice, \"or\" more", printings: [[ALPHA, "ALP-EN002", UR], [ALPHA, "ALP-EN002", CR]] as [string, string, string][] },
    { id: 3, name: "Two Pictures", images: [3, 33], printings: [[ALPHA, "ALP-EN003", UR]] as [string, string, string][] },
    { id: 4, name: "Written so", printings: [[ALPHA, "ALP-EN004", UR]] as [string, string, string][] },
    { id: 5, name: "Not Sold", printings: [[ALPHA, "ALP-EN005", UR]] as [string, string, string][] },
  ],
};
const NAMES: Record<number, [expansion: number, name: string]> = {
  10: [7, "Alone"], 20: [7, `Twice, ""or"" more`], 21: [7, `Twice, ""or"" more`], 30: [7, "Two Pictures"], 31: [7, "Two Pictures"], 40: [7, "Written SO"], 60: [7, "Token"], 11: [8, "Alone"], 32: [8, "Two Pictures"], 90: [9, "Nothing"],
};
const saveProducts = async (names = NAMES) => {
  await mkdir(join(process.env.DATA_DIR!, "sources/cardmarket"), { recursive: true });
  const products = Object.entries(names).map(([id, [idExpansion, name]]) => ({ idProduct: Number(id), name, idCategory: 5, categoryName: "Yugioh Single", idExpansion, idMetacard: Number(id[0]), dateAdded: "2022-01-27 00:00:00" }));
  await writeFile(join(process.env.DATA_DIR!, "sources/cardmarket/products_singles_3.json"), JSON.stringify({ version: 1, products }));
};

/** Runs the command. Answers with the number of the end and with what it has printed. */
async function match(words: string, file = ""): Promise<{ code: number; out: string; problems: string }> {
  vi.spyOn(process, "stdin", "get").mockReturnValue(Readable.from([file]) as typeof process.stdin);
  const parts: string[] = [];
  const write = vi.spyOn(process.stdout, "write").mockImplementation((part, done) => {
    parts.push(String(part));
    (done as (() => void) | undefined)?.();
    return true;
  });
  say.mockClear();
  complain.mockClear();
  const code = await command(words.split(" "), running, {}).finally(() => write.mockRestore());
  return { code, out: parts.join("") || say.mock.calls.flat().join("\n"), problems: complain.mock.calls.flat().join("\n") };
}
const links = async () =>
  Object.fromEntries((await sql<{ id: string; to: string[] }>`
    SELECT r.external_id AS id, array_agg(p.collector_number || ' ' || y.name || ' ' || p.art_key || ' ' || v.edition ORDER BY v.edition) AS to FROM market.product_ref r JOIN catalog.printing_variant v USING (variant_id)
      JOIN catalog.printing p USING (printing_id) JOIN catalog.rarity y USING (rarity_id) GROUP BY 1`.execute(db)).rows.map(({ id, to }) => [id, to]));
const log = async () => (await sql<{ job: string; status: string; error: string | null; stats: Record<string, unknown> }>`
  SELECT job, status, error, stats FROM ingest.sync_run JOIN ingest.source USING (source_id) WHERE code = 'cardmarket' ORDER BY sync_run_id`.execute(db)).rows;

let id: Record<string, string> = {};
beforeEach(async () => {
  await withoutCards();
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await importAnswers(CATALOGUE);
  await saveProducts();
  await saveDay("yugioh", 0, { 10: 1.5, 20: 2, 21: 30, 30: 0, 40: 4, 60: 5 });
  id = Object.fromEntries((await printings()).filter(({ set }) => set === "alpha").map(({ code, rarity, printingId }) => [`${code.slice(-1)} ${rarity}`, printingId]));
  await asOwner((owner) => owner.query("INSERT INTO catalog.printing_variant (printing_id, edition) VALUES ($1, 'first')", [id[`3 ${UR}`]]));
});

const HEADER = "choice,idProduct,name,idMetacard,printing_id,code,rarity,art_key";
/** The rows of the list with what the person has written. */
const listed = (x: Partial<Record<"20 CR" | "20 UR" | "21 CR" | "21 UR" | "30" | "31" | "40", string>> = {}, arts = ["", ""], written = "") => [
  HEADER,
  ",60,Token,6,,,,",
  `${x["20 CR"] ?? ""},20,"Twice, ""or"" more",2,${id[`2 ${CR}`]},ALP-EN002,Collector's Rare,`, `${x["20 UR"] ?? ""},20,"Twice, ""or"" more",2,${id[`2 ${UR}`]},ALP-EN002,Ultra Rare,`,
  `${x["21 CR"] ?? ""},21,"Twice, ""or"" more",2,${id[`2 ${CR}`]},ALP-EN002,Collector's Rare,`, `${x["21 UR"] ?? ""},21,"Twice, ""or"" more",2,${id[`2 ${UR}`]},ALP-EN002,Ultra Rare,`,
  `${x["30"] ?? ""},30,Two Pictures,3,${id[`3 ${UR}`]},ALP-EN003,Ultra Rare,${arts[0]}`, `${x["31"] ?? ""},31,Two Pictures,3,${id[`3 ${UR}`]},ALP-EN003,Ultra Rare,${arts[1]}`,
  `${x["40"] ?? ""},40,Written SO,4,${written},,,`,
];
const csv = (rows: string[]) => rows.map((row) => `${row}\r\n`).join("");

test("the best expansions and the list to confirm, and nothing is written", async () => {
  const before = await everything();
  const best = await match("list alpha");
  expect([best.code, best.out.split("\n")]).toEqual([0, ["Alpha: 5 cards, 6 printings", "expansion  its cards in the set  products", "7          3                     7", "8          2                     2"]]);
  const { rows: [set] } = await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.card_set WHERE name = ${ALPHA}`.execute(db);
  for (const asked of [ALPHA, set!.id]) expect((await match(`list ${asked}`)).out).toBe(best.out); // its name, or the number in the address of its page
  const list = await match("list alpha 7");
  expect([list.code, list.out]).toEqual([0, csv(listed())]);
  expect(await everything()).toEqual(before);
  expect(await log()).toEqual([]);
});

test("the products are downloaded again after a day", async () => {
  const path = join(process.env.DATA_DIR!, "sources/cardmarket/products_singles_3.json");
  const fresh = (await readFile(path, "utf8")).replaceAll('"idExpansion":8', '"idExpansion":80');
  const asked = answer({ "/products_singles_3.json": fresh });
  expect((await match("list alpha")).out).toContain("\n8  ");
  await utimes(path, new Date(), new Date(Date.now() - 25 * 60 * 60 * 1000));
  expect((await match("list alpha")).out).toContain("\n80  ");
  await match("list alpha");
  expect(asked).toEqual(["https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_3.json"]);
});

test("saves what is confirmed, and the same file again changes nothing", async () => {
  await own(id[`2 ${UR}`]!);
  const confirmed = listed({ "20 UR": "x", "21 CR": "X", "30": "x", "31": "x", "40": "x" }, ["3", "my-own"], id[`4 ${UR}`]);
  // As a spreadsheet gives it back: with semicolons, another end of the lines and a mark at the start.
  const file = `\uFEFF${csv(confirmed).replace(/"Twice, ""or"" more"/g, "Twice").replaceAll(",", ";").replaceAll("\r\n", "\n")}\n`;
  expect((await match("save alpha 7", file)).code).toBe(0);

  const saved = {
    10: ["ALP-EN001 Ultra Rare  none"], 20: ["ALP-EN002 Ultra Rare  none"], 21: ["ALP-EN002 Collector's Rare  none"], 30: ["ALP-EN003 Ultra Rare 3 first", "ALP-EN003 Ultra Rare 3 none"],
    31: ["ALP-EN003 Ultra Rare my-own first", "ALP-EN003 Ultra Rare my-own none"], 40: ["ALP-EN004 Ultra Rare  none"],
  };
  expect(await links()).toEqual(saved);
  expect((await printings()).filter(({ card }) => card === "Two Pictures").map(({ art, image, versions }) => [art, image, versions])).toEqual([["3", "https://example.com/small/3.jpg", ["first", "none"]], ["my-own", null, ["first", "none"]]]);
  const { rows: manual } = await sql`SELECT art_key AS art, bool_and(is_manual) AS manual FROM catalog.printing JOIN catalog.printing_variant USING (printing_id) WHERE art_key <> '' GROUP BY 1 ORDER BY 1`.execute(db);
  expect(manual).toEqual([{ art: "3", manual: false }, { art: "my-own", manual: true }]);
  const { rows: refs } = await sql`SELECT external_id AS id, slug FROM catalog.set_ref r JOIN catalog.card_set USING (set_id) JOIN ingest.source s ON s.source_id = r.source_id WHERE s.code = 'cardmarket'`.execute(db);
  expect(refs).toEqual([{ id: "7", slug: "alpha" }]);
  const { rows: prices } = await sql`SELECT reference_price AS price, captured_on::text AS day FROM market.price_current ORDER BY 1`.execute(db);
  expect(prices).toEqual(["1.50", "2.00", "4.00", "30.00"].map((price) => ({ price, day: day(0) })));
  const { rows: due } = await sql`SELECT username, value_due_from = current_date - 10 AS marked FROM portfolio.app_user WHERE value_due_from <= current_date`.execute(db);
  expect(due).toEqual([{ username: "mario", marked: true }]);

  const stats = {
    set: "Alpha", expansion: "7", products: 7, by_themselves: 1, by_hand: 5, not_matched: ["60 Token"], printings: 7, printings_without_product: ["ALP-EN005 Not Sold, Ultra Rare"],
    prices_of: day(0), linked_in_prices: 5, linked_with_trend: 4, files_left_out: [],
  };
  expect(await log()).toEqual([{ job: "cards", status: "ok", error: null, stats: { ...stats, links_changed: 8, pictures: 2, search: expect.any(Number) } }]);

  const before = await everything();
  expect((await match("save alpha 7", file)).code).toBe(0);
  expect(await everything()).toEqual(before);
  expect((await log())[1]).toEqual({ job: "cards", status: "ok", error: null, stats: { ...stats, links_changed: 0, pictures: 0 } });

  // The list has now a row for each picture. As it is, it changes nothing either, and neither does the next import.
  const again = (await match("list alpha 7")).out;
  const chosen = again.split("\r\n").filter((row) => row.startsWith("x")).map((row) => row.replace(/"[^"]*(""[^"]*)*"/, "").split(","));
  expect(chosen.map(([, product, , , , code, rarity, art]) => [product, code, rarity, art])).toEqual([
    ["20", "ALP-EN002", UR, ""], ["21", "ALP-EN002", CR, ""], ["30", "ALP-EN003", UR, "3"], ["31", "ALP-EN003", UR, "my-own"], ["40", "ALP-EN004", UR, ""]]);
  await match("save alpha 7", again);
  await importAnswers(CATALOGUE);
  expect(await everything()).toEqual(before);
});

test("a correction moves the links, and a product without an x loses its own", async () => {
  await match("save alpha 7", csv(listed({ "20 UR": "x", "21 CR": "x", "30": "x" })));
  await match("save alpha 7", csv(listed({ "20 CR": "x", "21 UR": "x", "31": "x" })));
  expect(await links()).toEqual({ 10: ["ALP-EN001 Ultra Rare  none"], 20: ["ALP-EN002 Collector's Rare  none"], 21: ["ALP-EN002 Ultra Rare  none"], 31: ["ALP-EN003 Ultra Rare  first", "ALP-EN003 Ultra Rare  none"] });
  await match("save alpha 7", csv(listed()));
  expect(await links()).toEqual({ 10: ["ALP-EN001 Ultra Rare  none"] });
  const { rows: prices } = await sql`SELECT reference_price AS price FROM market.price_current`.execute(db);
  expect(prices).toEqual([{ price: "1.50" }]);
  // The expansion was of the other set.
  expect((await match("save reissue 7", csv([HEADER, ...[20, 21, 30, 31, 40, 60].map((one) => `,${one},,,,,,`)]))).code).toBe(0);
  expect(await links()).toEqual({ 10: ["REI-EN001 Ultra Rare  none"] });
});

test("a list with a mistake names every wrong row and saves nothing", async () => {
  const before = await everything();
  const [head, token, cr20, ur20, cr21, ur21, ...others] = listed({ "20 CR": "x", "20 UR": "x", "21 CR": "x", "30": "x", "31": "x", "40": "x" }, ["3", ""]);
  const wrong = [head!, token!, cr20!, ur20!, cr21!, `y${ur21}`, ...others, ",99,Other,9,,,,", ",60,Token,6,123456,,,", `x,60,Token,6,${id[`1 ${UR}`]},,,`];
  const { code, problems } = await match("save alpha 7", csv(wrong));
  expect([code, problems.split("\n")]).toEqual([1, [
    "row 4: the product 20 has an x in the row 3 too", `row 6: "y" is not a choice, write x or nothing`, "row 9: an x without a printing", "row 10: the product 99 is not one of this list", "row 11: the printing 123456 is not of this set",
    "row 5: the same printing as the row 3, without two different art_key", "row 8: the same printing as the row 7, without two different art_key", `row 12: the printing ${id[`1 ${UR}`]} has already the product 10, which has its name`,
  ]]);
  expect((await match("save alpha 7", csv(listed().slice(0, -1)))).problems).toBe("the product 40, Written SO, has no row");
  expect((await match("save alpha 7", "a,b\r\n1,2\r\n")).problems).toBe("the list has no column choice, idProduct, printing_id, art_key");
  expect((await match("save alpha 70", csv(listed()))).problems).toBe("no product has the expansion 70");
  expect(await everything()).toEqual(before);
  expect((await log()).map(({ job, status }) => `${job} ${status}`)).toEqual(Array(4).fill("cards failed"));
});

test("a wrong command, and a program that is working", async () => {
  expect(await program(["match"], {})).toBe(2);
  for (const words of ["", "list", "save alpha", "list alpha seven", "list alpha 7 8", "other alpha 7", "list nothing", "save nothing 7"]) expect([words, (await match(words)).code]).toEqual([words, 2]);
  await alone(running, async () => expect((await match("save alpha 7", csv(listed()))).code).toBe(3));
  expect(await log()).toEqual([]);
});
