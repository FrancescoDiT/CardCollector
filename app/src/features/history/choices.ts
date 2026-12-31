// What the person has chosen in the history. It is in the address, `?search=lob&kind=sale&days=30&page=2`, and `page` is how many pages are open.
import type { history } from "@/contracts/copies.ts";
import type { InputOf } from "@/contracts/core.ts";
import { MovementKind, PageNumber, Range, SearchText } from "@/contracts/values.ts";
import type { Scope } from "@/lib/game.ts";

type Question = InputOf<typeof history>;
export type Filters = Required<Pick<Question, "search" | "kind" | "days">>;
export type Choices = Filters & { pages: number };
export const NO_FILTERS: Filters = { search: "", kind: null, days: null };

type Words = Readonly<Record<string, string | string[] | undefined>>;
/** A word of the address that is not right is as if it were not there. */
export function choicesIn(words: Words): Choices {
  const word = (name: string) => [words[name]].flat().at(-1);
  return {
    search: SearchText.catch("").parse(word("search") ?? ""),
    kind: MovementKind.nullable().catch(null).parse(word("kind") ?? null),
    days: Range.nullable().catch(null).parse(Number(word("days")) || null),
    pages: PageNumber.catch(1).parse(Number(word("page")) || 1),
  };
}

export function addressOf(game: Scope, { search, kind, days, pages }: Choices): string {
  const words = { search: search.trim(), kind, days, page: pages > 1 ? pages : null, game };
  return new URLSearchParams(Object.entries(words).flatMap(([name, value]) => (value ? [[name, String(value)]] : []))).toString();
}

/** The same words in the same order on the server and in the browser, so the first page is not asked twice. */
export const questionOf = (game: Scope, { search, kind, days }: Filters, page: number) => ({ game, search: search.trim(), kind, days, page }) satisfies Question;
