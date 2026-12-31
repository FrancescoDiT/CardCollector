import { expect, test } from "vitest";
import { moved, sorted, type Card } from "@/features/custom-sets/card-list.ts";

const card = (printingId: string, name: string, setId: string, releasedOn: string | null, number: string, lowest: string | null) =>
  ({ printingId, name: { text: name, lang: "en" }, set: { setId, releasedOn }, number, lowest }) as unknown as Card;
const cards = [
  card("1", "Zard", "7", "2020-01-01", "10", "9.50"),
  card("2", "abra", "7", "2020-01-01", "9", null),
  card("3", "Mew", "8", null, "1", "100.00"),
  card("4", "Mew", "6", "1999-01-09", "5", "100.00"),
];
const order = (by: Parameters<typeof sorted>[1]) => sorted(cards, by, "en").map(({ printingId }) => printingId).join("");

test("the oldest expansion is first, its numbers are numbers, and one without a day is last", () => expect(order("byNumber")).toBe("4213"));
test("the names do not look at capital letters, and the same name follows the expansions", () => expect(order("byName")).toBe("2431"));
test("the highest price is first, and a card without one is last", () => expect(order("byPrice")).toBe("4312"));
test("a card that changes place moves only the ones in between", () => {
  expect(moved(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  expect(moved(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
});
