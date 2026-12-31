// What a person chooses in the pages of the sets. It is in the address, so a reload and Back find it.
import type { InputOf } from "@/contracts/core.ts";
import { checklist, CountBy, type list } from "@/contracts/sets.ts";
import { PageNumber, SearchText } from "@/contracts/values.ts";
import type { Scope } from "@/lib/game.ts";

export type PartName = InputOf<typeof list>["part"];
export type Filters = { part: PartName | "all"; search: string; ownedOnly: boolean };
export type Show = "all" | "owned" | "missing";

type Words = Readonly<Record<string, string | string[] | undefined>>;
const wordIn = (words: Words, name: string) => [words[name]].flat().at(-1);

/** The filters of the list: `?part=coming&search=lob&owned=1`. A word that is not right is as if it were not there. */
export function filtersIn(words: Words): Filters {
  const part = wordIn(words, "part");
  return { part: part === "coming" || part === "released" ? part : "all", search: SearchText.catch("").parse(wordIn(words, "search") ?? ""), ownedOnly: wordIn(words, "owned") === "1" };
}

/** How many pages are open of the sets that are out, `page`, and of the ones to come, `soon`. */
export const pagesIn = (words: Words): Record<PartName, number> => {
  const pages = (name: string) => PageNumber.catch(1).parse(Number(wordIn(words, name)) || 1);
  return { released: pages("page"), coming: pages("soon") };
};

/** The same words in the same order on the server and in the browser, so the first page is not asked twice. */
export const questionOf = (game: Scope, { search, ownedOnly }: Filters, part: PartName) => ({ game, part, search, ownedOnly, page: 1 }) satisfies InputOf<typeof list>;

/** In the page of a set: `?count=version&show=missing`. */
export const cardsIn = (words: Words) => ({
  countBy: CountBy.catch("place").parse(wordIn(words, "count")),
  show: checklist.input.shape.show.catch("all").parse(wordIn(words, "show")) as Show,
});
