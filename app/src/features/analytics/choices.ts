import type { z } from "zod";
import { Period } from "@/contracts/analytics.ts";

/** What the person has chosen in the address, `?days=30` or `?from=2026-03-01&to=2026-04-12`. Null is the period of the settings. */
export type Chosen = z.output<typeof Period> | null;

type Words = Readonly<Record<string, string | string[] | undefined>>;
/** A period that is not well written is as if it were not there. */
export function periodIn(words: Words): Chosen {
  const word = (name: string) => [words[name]].flat().at(-1);
  const [from, to, days] = [word("from"), word("to"), word("days")];
  return Period.nullable().catch(null).parse(from && to ? { from, to } : days ? { days: Number(days) } : null);
}

/** Writes it in the words of an address, and leaves the others there. */
export function writePeriod(words: URLSearchParams, chosen: NonNullable<Chosen>) {
  for (const name of ["days", "from", "to"]) words.delete(name);
  for (const [name, value] of Object.entries(chosen)) words.set(name, String(value));
}
