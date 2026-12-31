"use client";
import type { ReactNode } from "react";
import { RowBones } from "@/components/app/bones.tsx";
import { useDayOf } from "@/components/app/moment.tsx";
import { Panel } from "@/components/app/panel.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import { collections, customSets } from "@/contracts/deleted-users.ts";
import { CoverSwatch, GameMarks, setIn, TakesMark } from "@/features/collections/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { AllPages } from "./all-pages.tsx";
import { CopiesAndValue, Nothing } from "./parts.tsx";
import type { User } from "./user-actions.tsx";

/** The collections, and under them the custom sets that the person made. */
export function CollectionsView({ user: { userId, collections: made } }: { user: User }) {
  const t = useT("deletedUsers.collections");
  const title = useT("customSets")("title");
  const input = { userId, page: 1 };
  const more = <li><RowBones rows={3} columns={2} /></li>;
  return (
    <>
      <AllPages
        contract={collections}
        input={input}
        waiting={<Panel bodyClassName="py-1"><RowBones rows={Math.max(1, Math.min(made, 8))} columns={2} /></Panel>}
        bones={more}
        none={<Nothing title={t("none")} />}
        frame={(rows) => <Panel bodyClassName="py-1"><ul className="divide-y">{rows}</ul></Panel>}
      >
        {({ items }) => items.map((one) => <CollectionRow key={one.collectionId} collection={one} />)}
      </AllPages>
      <AllPages contract={customSets} input={input} waiting={null} bones={more} none={null} frame={(rows) => <Panel title={title} bodyClassName="py-1"><ul className="divide-y">{rows}</ul></Panel>}>
        {({ items }) => items.map((one) => <CustomSetRow key={one.customSetId} set={one} />)}
      </AllPages>
    </>
  );
}

const Row = ({ swatch, name, marks, text, children }: { swatch?: ReactNode; name: string; marks: ReactNode; text: string; children: ReactNode }) => (
  <li className="flex items-center gap-3 py-3">
    {swatch}
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-2 text-sm font-medium"><span className="truncate" title={name}>{name}</span>{marks}</p>
      <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{text}</p>
    </div>
    {children}
  </li>
);

function CollectionRow({ collection: { name, hue, takes, description, createdAt, copies, value } }: { collection: OutputOf<typeof collections>["items"][number] }) {
  const t = useT("deletedUsers.collections");
  const day = useFormat().dayMedium(useDayOf()(createdAt));
  const set = setIn(takes);
  return (
    <Row swatch={<CoverSwatch hue={hue} />} name={name} marks={<TakesMark takes={takes} className="size-3.5" />} text={[description, set && t("completes", { set }), t("created", { day })].filter(Boolean).join(" · ")}>
      <CopiesAndValue copies={copies} value={value} />
    </Row>
  );
}

function CustomSetRow({ set: { name, games, description, createdAt, cards, owned } }: { set: OutputOf<typeof customSets>["items"][number] }) {
  const t = useT("deletedUsers.collections");
  const progress = useT("customSets");
  const words = useT("common.game");
  const { dayMedium, integer, list } = useFormat();
  const day = dayMedium(useDayOf()(createdAt));
  return (
    <Row name={name} marks={<><GameMarks games={games} className="size-3.5" /><span className="sr-only">{list(games.map((game) => words(game)))}</span></>} text={[description, t("setCreated", { day })].filter(Boolean).join(" · ")}>
      <p className="shrink-0 text-sm tabular-nums">{progress("progress", { have: integer(owned), total: integer(cards) })}</p>
    </Row>
  );
}
