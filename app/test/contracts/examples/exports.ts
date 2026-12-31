import type * as exportFiles from "../../../src/contracts/exports.ts";
import type { Examples } from "./example.ts";

export const examples: Examples<typeof exportFiles> = {
  summary: { input: {}, output: { nothing: false, copies: 26210, kindsOfCopy: 9813 } },
  everything: { input: {}, output: null },
  cards: { input: {}, output: null },
};
