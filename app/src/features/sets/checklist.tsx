"use client";
import { LayoutGridIcon, TableIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { ComponentType, ReactNode } from "react";
import type { z } from "zod";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed } from "@/components/app/later.tsx";
import { MorePages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import type { OutputOf, Reading } from "@/contracts/core.ts";
import type { checklist, ChecklistRow } from "@/contracts/sets.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress, useOpenPages } from "@/lib/address-choice.ts";
import { Around } from "@/lib/block.tsx";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { GRID } from "./checklist-grid.tsx";
import { TABLE } from "./checklist-table.tsx";
import { cardsIn, type Show } from "./choices.ts";
import type { Counted } from "./completion.tsx";
import { useAsAnswered, useLiveBlock } from "./live-block.ts";

type Row = z.output<typeof ChecklistRow>;
/** The reading of an expansion or of a custom set: both give these rows and these counts. */
export type ListOfCards = Reading<z.ZodType, (typeof checklist)["output"]>;
type Answer = OutputOf<typeof checklist>;
/** What a row of the list is. In a custom set it is a card that the person has chosen, and it says its whole code, because the cards come from many sets. */
export type Listed = Counted | "chosen";
/** `heart` is the button that adds a card to the wishlist, or takes it away. */
export type RowProps = { row: Row; counted: Listed; heart: (row: Row, counted: Listed) => ReactNode };
/** How the same pages of cards are drawn. */
export type Layout = {
  Frame: ComponentType<{ counted: Listed; children: ReactNode }>;
  Page: ComponentType<{ old: boolean; children: ReactNode }>;
  Item: ComponentType<RowProps>;
  Bone: ComponentType<{ i: number }>;
  /** Something that is not a card, as wide as the list. */
  Whole: ComponentType<{ children: ReactNode }>;
};

type Props = {
  contract: ListOfCards;
  /** The question of the list, without `show` and `page`. */
  of: object;
  drawn: Drawn<ListOfCards>;
  /** What a place is with the choice of now. */
  counting: Listed;
  heart: RowProps["heart"];
  /** What can be done with all the missing cards. */
  tools: (counts: Answer["counts"]) => ReactNode;
};

const LAYOUTS = { grid: GRID, table: TABLE };
/** The one of the address, or the one of the settings, where the binder is a grid too: a set has no pockets. */
function useView(): keyof typeof LAYOUTS {
  const chosen = useSearchParams().get("view");
  const { settings: { cardView } } = useFrame();
  return (chosen ?? cardView) === "table" ? "table" : "grid";
}

/** The cards of a set, owned and missing. It does not ask which set it is: an expansion and a custom set share it. */
export function Checklist({ contract, of, drawn, counting, heart, tools }: Props) {
  const t = useT("sets.list");
  const custom = useT("customSets");
  const { show } = cardsIn(Object.fromEntries(useSearchParams()));
  const view = useView();
  const layout = LAYOUTS[view];
  const input = { ...of, show };
  const first = useLiveBlock(contract, { ...input, page: 1 }, drawn);
  const data = first.data ?? drawn.data;
  const counted = useAsAnswered(counting, first);
  const [open, more] = useOpenPages(data.pages);
  const { counts, items, total } = data;
  return (
    <Panel title={counting === "chosen" ? custom("chosen.title") : t("title")} description={t(counted)}>
      <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-3">
        <ShowPicker show={show} counts={counts} />
        <Segmented
          label={t("view.label")}
          value={view}
          onChange={(next) => changeAddress({ view: next })}
          options={[{ value: "grid", title: t("view.grid"), label: <ViewLabel icon={<LayoutGridIcon />} text={t("view.grid")} /> }, { value: "table", title: t("view.table"), label: <ViewLabel icon={<TableIcon />} text={t("view.table")} /> }]}
        />
        {counts.missing > 0 && <Around value={first}>{tools(counts)}</Around>}
      </div>
      {first.error && <Failed code={first.error.code} again={first.again} />}
      {total === 0 && !first.old ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{show !== "owned" ? t("noneMissing") : counting === "chosen" ? custom("page.noneOwned") : t("noneOwned")}</p>
      ) : (
        <>
          <layout.Frame counted={counted}>
            <Around value={first}><layout.Page old={first.old}>{items.map((row) => <layout.Item key={keyOf(row)} row={row} counted={counted} heart={heart} />)}</layout.Page></Around>
            {Array.from({ length: open - 1 }, (_, i) => <NextRows key={i} contract={contract} input={{ ...input, page: i + 2 }} rows={Math.min(PAGE_SIZE, total - (i + 1) * PAGE_SIZE)} layout={layout} counted={counted} heart={heart} />)}
          </layout.Frame>
          <MorePages total={total} open={open} onMore={more} byItself />
        </>
      )}
    </Panel>
  );
}

export function ChecklistBones({ chosen = false }: { chosen?: boolean }) {
  const t = useT("sets.list");
  const custom = useT("customSets.chosen");
  const { Frame, Page, Bone: Item } = LAYOUTS[useView()];
  return (
    <Panel title={chosen ? custom("title") : t("title")} description={<WordBone chars={28} />}>
      <div aria-hidden className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-3"><Bone className="h-8 w-64" /><Bone className="h-8 w-20 sm:w-40" /><Bone className="h-7 w-72 max-w-full lg:ml-auto lg:w-120" /></div>
      <Frame counted="number"><Page old={false}>{Array.from({ length: 12 }, (_, i) => <Item key={i} i={i} />)}</Page></Frame>
    </Panel>
  );
}

const keyOf = ({ printing, version }: Row) => `${printing.printingId} ${version.variantId}`;

/** A page after the first one. `rows` are the cards that it will have. */
function NextRows({ contract, input, rows, layout: { Page, Item, Bone: Waits, Whole }, counted, heart }: Pick<Props, "contract" | "heart"> & { input: object; rows: number; layout: Layout; counted: Listed }) {
  const live = useLive(contract, input);
  const { data, old, error, again } = live;
  return (
    <Around value={live}>
      <Page old={old}>
        {error && <Whole><Failed code={error.code} again={again} /></Whole>}
        {data ? data.items.map((row) => <Item key={keyOf(row)} row={row} counted={counted} heart={heart} />) : !error && Array.from({ length: rows }, (_, i) => <Waits key={i} i={i} />)}
      </Page>
    </Around>
  );
}

function ShowPicker({ show, counts }: { show: Show; counts: Answer["counts"] }) {
  const t = useT("sets.list.show");
  const { integer } = useFormat();
  return (
    <Segmented
      label={t("label")}
      value={show}
      onChange={(next) => changeAddress({ show: next === "all" ? null : next, page: null })}
      options={(["all", "owned", "missing"] as const).map((value) => ({ value, label: <>{t(value)}<span className="font-normal tabular-nums">{integer(counts[value])}</span></> }))}
    />
  );
}

const ViewLabel = ({ icon, text }: { icon: ReactNode; text: string }) => <span className="flex items-center gap-1.5 [&_svg]:size-3.5">{icon}<span className="sr-only sm:not-sr-only">{text}</span></span>;
