import type { Days } from "@/components/charts/range-picker.tsx";
import { Range } from "@/contracts/values.ts";

type Words = Readonly<Record<string, string | string[] | undefined>>;

/** The period of the value chart, `?days=30`. Null when the address does not say it, or not well: then it is the one of the settings. */
export const daysIn = (words: Words): Days | null => Range.nullable().catch(null).parse(Number([words.days].flat().at(-1)) || null);
