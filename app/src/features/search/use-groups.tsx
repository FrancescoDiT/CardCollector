import { ArrowRightIcon } from "lucide-react";
import { useFrame } from "@/components/app/frame.tsx";
import { EVERY_PAGE } from "@/components/app/pages.ts";
import { activeFilters, filtersFrom, savedFilters } from "@/contracts/cards.ts";
import { opened, type everything } from "@/contracts/catalogue.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { search } from "@/i18n/en/search.ts";
import { useT } from "@/i18n/use-t.ts";
import { useGame } from "@/lib/game.ts";
import { useLive } from "@/lib/live.tsx";
import { plain, wordsOf } from "@/lib/words.ts";
import { inBothLanguages, useActions, type Findable } from "./actions.tsx";
import { thingsOf } from "./opened-before.ts";
import { useListWith, useRows, type Row } from "./rows.tsx";

/** Of each kind that the browser finds by itself, as the server does with the others. */
const MOST = 4;

export type Found = OutputOf<typeof everything>;
export type GroupName = keyof typeof search.group;
export type Group = { name: GroupName; rows: Row[] };

const rowsOf = (all: readonly Findable[]) => all.map(({ row }) => row);
const wordsFor = (name: string) => inBothLanguages(({ common, search }) => [common.nav, search.alsoFound].map((texts: Partial<Record<string, string>>) => texts[name] ?? "").join(" "));

/** What the panel lists. `before` has the keys of the last things opened. */
export function useGroups(before: readonly string[]) {
  const t = useT("search");
  const { administrator } = useFrame();
  const rows = useRows();
  const listWith = useListWith();
  const actions = useActions();
  const things = thingsOf(before);
  const last = useLive(opened, things.length > 0 ? { things } : null);
  const saved = useLive(savedFilters, { game: useGame() });

  const { savedFilters: all = [], names } = saved.data ?? {};
  // One whose filters are all gone has nothing to show.
  const filters: Findable[] = all.filter((one) => activeFilters(one.filters).length > 0).map((one) => ({ row: rows.filter(one, names!), words: one.name }));
  const pages: Findable[] = EVERY_PAGE.filter((page) => administrator || !page.administrator).map((page) => ({ row: rows.page(page), words: wordsFor(page.name) }));

  /** What the browser finds by itself, at once. */
  const here = (query: string): Group[] => {
    const typed = wordsOf(query);
    const found = (among: readonly Findable[]) => rowsOf(among.filter((one) => typed.every((word) => plain(one.words).replaceAll("-", " ").includes(word))).slice(0, MOST));
    return [{ name: "filters", rows: found(filters) }, { name: "pages", rows: found(pages) }, { name: "actions", rows: found(actions) }];
  };
  /** What the server has found, in its order. */
  const there = ({ owned, inList, others, sets, customSets, collections }: Found, query: string): Group[] => {
    const list: Row = { key: "action:list", icon: <ArrowRightIcon />, text: t("allCards", { n: inList }), href: listWith(filtersFrom({ query: query.trim() })) };
    return [
      { name: "owned", rows: [...owned.map(rows.card), ...(inList > owned.length ? [list] : [])] },
      { name: "others", rows: others.map(rows.card) },
      { name: "sets", rows: sets.map(rows.set) },
      { name: "customSets", rows: customSets.map(rows.customSet) },
      { name: "collections", rows: collections.map(rows.collection) },
    ];
  };
  /** The last things opened, as they are now. One that is gone has no row. */
  const lastOpened = (): Group[] => {
    const now = [...(last.data?.things ?? []).map(rows.thing), ...rowsOf(filters), ...rowsOf(pages)];
    return [{ name: "before", rows: before.flatMap((key) => now.find((row) => row.key === key) ?? []) }];
  };
  /** What can be chosen before a word is typed. */
  const always: Group[] = [{ name: "filters", rows: rowsOf(filters).slice(0, MOST) }, { name: "pages", rows: rowsOf(pages) }, { name: "actions", rows: rowsOf(actions) }];

  return { here, there, lastOpened, always, last, saved, reading: things.length > 0 && last.data === null && last.error === null };
}
