import type { z } from "zod";
import type * as trades from "../../../src/contracts/trades.ts";
import type { Examples } from "./example.ts";
import { dragon, firstEdition, unlimited } from "./things.ts";

/** Five copies, two to keep and two in a collection: three are offered, the most worn first. */
const offers: z.input<typeof trades.list.output>["items"][number]["offers"] = [
  { lang: "it", condition: "PL", copies: 1, price: "24.90" },
  { lang: "en", condition: "GD", copies: 1, price: "24.90" },
  { lang: "it", condition: "NM", copies: 1, price: "24.90" },
];

export const examples: Examples<typeof trades> = {
  summary: {
    input: { game: "yugioh" },
    output: {
      value: { value: "74.70", priced: 3, unpriced: 0 },
      versions: 1,
      blocked: 0,
      languages: ["it", "en"],
      leftOut: 1,
      owns: { here: true, anywhere: true },
    },
  },
  list: {
    input: { game: "yugioh" },
    output: { items: [{ printing: dragon, version: unlimited, owned: 5, free: 3, offers, value: "74.70" }], page: 1, pages: 1, total: 1 },
  },
  leftOut: {
    input: { game: null },
    output: { items: [{ printing: dragon, version: firstEdition }], page: 1, pages: 1, total: 1 },
  },
  text: {
    input: { game: "yugioh", lang: "it" },
    output: {
      sets: [
        {
          game: "yugioh",
          name: dragon.set.name,
          lines: offers.filter(({ lang }) => lang === "it").map((offer) => ({ ...offer, name: dragon.name, code: "LDD-I001", version: unlimited })),
        },
      ],
      value: { value: "49.80", priced: 2, unpriced: 0 },
      left: 0,
    },
  },
  leaveOut: { input: { variantId: "71402" }, output: {} },
  putBack: { input: { variantId: "71402" }, output: {} },
};
