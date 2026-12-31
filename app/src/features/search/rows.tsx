import { BookmarkIcon, Grid3x3Icon } from "lucide-react";
import type { ReactNode } from "react";
import type { z } from "zod";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import type { Entry } from "@/components/app/pages.ts";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { SetMark } from "@/components/cards/set-picture.tsx";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import { readAddress, writeAddress, type Filters, type savedFilters } from "@/contracts/cards.ts";
import type { opened, PanelCard, PanelCollection, PanelCustomSet } from "@/contracts/catalogue.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { CollectionMark, sayGone, useLabels } from "@/features/cards/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useLastList } from "@/lib/last-list.ts";

export type Row = {
  /** Its kind and its number, "card:31". */
  key: string;
  icon: ReactNode;
  text: ReactNode;
  detail?: ReactNode;
  /** A few words on the right. */
  end?: string;
  /** Done before the page opens, or alone when there is no page. */
  run?: () => void;
  href?: string;
};
type Saved = OutputOf<typeof savedFilters>;
type Thing = OutputOf<typeof opened>["things"][number];

/** The list of the cards with other filters, in the order and in the view in which the person has left it. */
export function useListWith() {
  const { searchParams } = new URL(useLastList(), "http://app");
  return (filters: Filters) => `/cards?${writeAddress({ ...readAddress(searchParams), filters, page: 1 })}`;
}

/** Makes a row of each kind of thing, so that the results and the last things opened look the same. */
export function useRows() {
  const t = useT("search");
  const words = useT("common");
  const gone = useT("cards.gone");
  const { textsOf } = useLabels();
  const listWith = useListWith();

  const card = (card: z.output<typeof PanelCard>): Row => ({
    key: `card:${card.printingId}`,
    icon: <CardArt card={card} size="small" className="w-8" />,
    text: <Name of={card.name} />,
    detail: (
      <CodeLine card={card} className="flex-nowrap">
        <span className="truncate"><Name of={card.set.name} /></span>
        {card.rarity && <span className="shrink-0">{card.rarity.name}</span>}
      </CodeLine>
    ),
    end: card.copies > 0 ? words("copies", { n: card.copies }) : undefined,
    href: `/cards/${card.printingId}`,
  });
  const set = (set: z.output<typeof SetBrief>): Row => ({
    key: `set:${set.setId}`,
    icon: set.symbol ? <SetMark set={set} className="size-4" /> : <GameMark game={set.game} />,
    text: <Name of={set.name} />,
    detail: set.code,
    href: `/sets/${set.setId}`,
  });
  const customSet = ({ customSetId, name, games, cards }: z.output<typeof PanelCustomSet>): Row => ({
    key: `customSet:${customSetId}`,
    icon: <Grid3x3Icon />,
    text: name,
    detail: games.map((game) => words(`game.${game}`)).join(", "),
    end: t("cards", { n: cards }),
    href: `/sets/custom/${customSetId}`,
  });
  const collection = ({ collectionId, name, hue, copies }: z.output<typeof PanelCollection>): Row => ({
    key: `collection:${collectionId}`,
    icon: <CollectionMark hue={hue} />,
    text: name,
    end: words("copies", { n: copies }),
    href: `/collections/${collectionId}`,
  });
  const filter = ({ savedFilterId, name, filters, gone: lost }: Saved["savedFilters"][number], names: Saved["names"]): Row => ({
    key: `filter:${savedFilterId}`,
    icon: <BookmarkIcon />,
    text: name,
    detail: textsOf(filters, names).join(", "),
    run: () => sayGone(lost, gone),
    href: listWith(filters),
  });
  const page = ({ href, name, icon: Icon }: Entry): Row => ({ key: `page:${href}`, icon: <Icon />, text: words(`nav.${name}`), href });

  const thing = (thing: Thing): Row => {
    switch (thing.kind) {
      case "card": return card(thing.card);
      case "set": return set(thing.set);
      case "customSet": return customSet(thing.customSet);
      case "collection": return collection(thing.collection);
    }
  };
  return { card, set, customSet, collection, filter, page, thing };
}
