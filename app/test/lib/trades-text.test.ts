import { expect, test } from "vitest";
import type { OutputOf } from "@/contracts/core.ts";
import type { text } from "@/contracts/trades.ts";
import { textOf } from "@/features/trades/text-of.ts";

const version = { variantId: "1", finish: "normal", edition: "none", detail: "", size: "standard" };
const answer = {
  sets: [
    {
      game: "pokemon", name: { text: "Set Base", lang: "it" },
      lines: [
        { lang: "it", condition: "EX", copies: 2, price: "1200.50", name: { text: "Clefairy", lang: "it" }, code: "BS 5/102", version: { ...version, finish: "holo", edition: "unlimited" } },
        { lang: "en", condition: "NM", copies: 1, price: null, name: { text: "Paralisi", lang: "it" }, code: "BS 44/102", version },
      ],
    },
    { game: "magic", name: { text: "Foundations", lang: "en" }, lines: [{ lang: "ja", condition: "GD", copies: 1, price: "0.40", name: { text: "Isola", lang: "it" }, code: "FDN 281", version }] },
  ],
  value: { value: "2401.40", priced: 3, unpriced: 1 },
  left: 0,
} as unknown as OutputOf<typeof text>;

test("the message has the cards by set, one line for each language and condition, and no price", () => {
  expect(textOf(answer, { language: "it", currency: "EUR", withPrices: false })).toBe(
    ["Doppioni da scambiare, 4 copie", "Pokémon, Set Base\n2x Clefairy, BS 5/102, Holo · Illimitata, IT, EX\n1x Paralisi, BS 44/102, EN, NM", "Magic, Foundations\n1x Isola, FDN 281, JA, GD"].join("\n\n"),
  );
});

test("with the prices each line has its own, also when there is none, and the total is at the end", () => {
  const lines = textOf(answer, { language: "en", currency: "USD", withPrices: true }).split("\n");
  expect(lines).toContain("2x Clefairy, BS 5/102, Holo · Unlimited, IT, EX, $1,200.50 each");
  expect(lines).toContain("1x Paralisi, BS 44/102, EN, NM, no price");
  expect(lines.at(-1)).toBe("Total $2,401.40, Cardmarket trend");
  expect(textOf({ ...answer, value: { value: "0.00", priced: 0, unpriced: 4 } }, { language: "en", currency: "USD", withPrices: true })).not.toContain("Total");
});
