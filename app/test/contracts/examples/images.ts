import type * as images from "../../../src/contracts/images.ts";
import type { Examples } from "./example.ts";

export const examples: Examples<typeof images> = {
  card: { input: { printingId: "40211", lang: "en", size: "medium" }, output: null },
  set: { input: { setId: "311", kind: "symbol" }, output: null },
  door: { input: { place: "5" }, output: null },
  readAgain: { input: { printingId: "40211", lang: "en" }, output: { changed: true } },
};
