import type { z } from "zod";
import { CardLanguage } from "@/contracts/values.ts";

export type Lang = z.output<typeof CardLanguage> | null;

/** The language of the address, `?lang=ja`. Null is all of them, also when the word is not right. */
export const langIn = (word: unknown): Lang => CardLanguage.nullable().catch(null).parse(word ?? null);
