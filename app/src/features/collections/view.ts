// What the person has chosen to see of a collection, and how it is written in the address. The server reads it too, for the first answer.
import { z } from "zod";
import { startFor } from "@/components/binder/pockets.ts";
import { BinderOrder } from "@/contracts/collections.ts";
import { GameScope, PageNumber, SearchText } from "@/contracts/values.ts";

const LAYOUTS = ["binder", "table"] as const;
/** Every word has its usual value when it is not in the address, or when what is there means nothing. */
const Address = z.object({
  game: GameScope.catch(null).default(null),
  view: z.enum(LAYOUTS).catch("binder").default("binder"),
  order: BinderOrder.nullable().catch(null).default(null),
  missing: z.string().default("").transform((word) => word !== "off"),
  search: SearchText.catch("").default(""),
  page: z.preprocess(Number, PageNumber).catch(1).default(1),
});

/** `order` is null for the usual one of the collection. `page` is the open one of the binder, or how many the table has. */
export type View = z.output<typeof Address>;
export type Layout = View["view"];

export const viewIn = (words: Readonly<Record<string, string | string[] | undefined>>): View =>
  Address.parse(Object.fromEntries(Object.entries(words).map(([name, word]) => [name, [word].flat().at(-1)])));

export function wordsOf({ game, view, order, missing, search, page }: View): string {
  const words = { game, view: view === "binder" ? null : view, order, missing: missing ? null : "off", search: search.trim(), page: page === 1 ? null : String(page) };
  return new URLSearchParams(Object.entries(words).filter((one): one is [string, string] => !!one[1])).toString();
}

/** What is asked about the cards. The binder and the table add their pages. */
export const questionOf = (collectionId: string, { game, order, missing, search }: View) => ({ collectionId, game, order, missing, search });
/** The two readings of the page. The first answer comes from the server, so the browser has to ask with the same words. */
export const binderInput = (collectionId: string, view: View, grey: boolean | null) => ({ ...questionOf(collectionId, view), grey, from: startFor(view.page), pages: 8 });
export const tableInput = (collectionId: string, view: View, page: number) => ({ ...questionOf(collectionId, view), page });
