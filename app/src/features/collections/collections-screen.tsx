"use client";
import { FolderPlusIcon, PackageOpenIcon, PlusIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { createContext, use, useLayoutEffect, useState, type ReactNode } from "react";
import { PricesNote, TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { WordsBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { Meter } from "@/components/charts/bars.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { create, list, pool } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { SetDoors } from "@/features/custom-sets/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import type { Action } from "@/lib/calls.ts";
import type { Scope } from "@/lib/game.ts";
import { BinderCover, CoverBones } from "./cover.tsx";
import { FlowBones } from "./flow-bones.tsx";
import { gamesOf, setIn } from "./limits.ts";
import { NewCollection } from "./new-collection.tsx";

// React Flow is loaded only when its tab is opened.
const Flow = dynamic(() => import("./flow.tsx").then((file) => file.Flow), { ssr: false, loading: () => <FlowBones /> });

const TABS = ["covers", "flow"] as const;
type Tab = (typeof TABS)[number];
const useTab = (): Tab => (useSearchParams().get("tab") === "flow" ? "flow" : "covers");

const Around = createContext<{ create: () => void; tell: (count: number) => void } | null>(null);

/** The collections of the person. `children` are the blocks of the server: the pool, and the covers with the diagram. */
export function CollectionsScreen({ game, onCreate, setDoors, children }: { game: Scope; onCreate: Action<typeof create>; setDoors: SetDoors; children: ReactNode }) {
  const t = useT("collections");
  const [count, tell] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <Around value={{ create: () => setCreating(true), tell }}>
      <Page>
        <PageHeader
          title={<span className="flex items-center gap-3">{game && <GameMark game={game} className="size-6" />}{t("title")}</span>}
          // Without a collection the line still takes its space.
          description={count === null ? <WordsBone text={t("count", { n: 10 })} /> : count === 0 ? "\u00A0" : t("count", { n: count })}
        >
          <Button aria-haspopup="dialog" onClick={() => setCreating(true)}><PlusIcon />{t("new")}</Button>
        </PageHeader>
        {children}
        <PricesNote />
      </Page>
      <NewCollection open={creating} onOpenChange={setCreating} onCreate={onCreate} setDoors={setDoors} />
    </Around>
  );
}

/** Gives the number of the collections to the header, which is outside every block. */
export function Tell({ count }: { count: number }) {
  const { tell } = use(Around)!;
  useLayoutEffect(() => tell(count), [count, tell]);
  return null;
}

type Cover = OutputOf<typeof list>["collections"][number];
type Shelf = { game: Scope; collections: Cover[]; games: OutputOf<typeof pool>["games"] };

/** The two tabs. The numbers of the diagram are the ones of the covers and of the pool. */
export const Shelf = (props: Shelf) => <InTabs covers={<Covers collections={props.collections} />} flow={<Flow {...props} />} />;
export const ShelfBones = () => <InTabs covers={<div className={COVERS}>{Array.from({ length: 6 }, (_, i) => <CoverBones key={i} />)}</div>} flow={<FlowBones />} />;

function InTabs(contents: Record<Tab, ReactNode>) {
  const t = useT("collections.tab");
  return (
    <Tabs value={useTab()} onValueChange={(next: Tab) => changeAddress({ tab: next === "covers" ? null : next })} className="gap-(--space-gap)">
      <TabsList aria-label={t("label")}>
        {TABS.map((value) => <TabsTrigger key={value} value={value} className="px-3 text-muted-foreground">{t(value)}</TabsTrigger>)}
      </TabsList>
      {TABS.map((value) => <TabsContent key={value} value={value}>{contents[value]}</TabsContent>)}
    </Tabs>
  );
}

const COVERS = "grid grid-cols-2 gap-(--space-gap) sm:grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))]";

function Covers({ collections }: Pick<Shelf, "collections">) {
  const t = useT("collections");
  const { create } = use(Around)!;
  return (
    <ul className={COVERS}>
      {collections.map((collection) => <li key={collection.collectionId}><CoverLink collection={collection} /></li>)}
      <li>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={create}
          className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-r-xl rounded-l-[5px] border border-dashed text-sm text-muted-foreground transition-colors outline-none hover:border-foreground/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <PlusIcon className="size-5" />
          {t("new")}
        </button>
      </li>
    </ul>
  );
}

function CoverLink({ collection: { collectionId, name, hue, takes, copies, value, top, progress } }: { collection: Cover }) {
  const t = useT("collections");
  const words = useT("common");
  const { integer } = useFormat();
  const set = setIn(takes);
  return (
    <AppLink prefetch={false} href={`/collections/${collectionId}`} className="group block rounded-r-xl rounded-l-[5px] outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
      <BinderCover name={name} hue={hue} games={gamesOf(takes)} custom={takes.kind === "customSet"} top={top}>
        <p className="flex flex-col gap-x-2 @[13rem]:flex-row @[13rem]:items-baseline @[13rem]:justify-between">
          <span>{copies > 0 ? words("copies", { n: copies }) : t("cover.empty")}</span>
          {value.priced > 0 && <TotalAmount total={value} as="round" className="text-sm font-semibold" />}
        </p>
        {value.unpriced > 0 && <p className="opacity-75">{t("cover.unpriced", { n: value.unpriced })}</p>}
        {progress && set && (
          <div className="mt-1 flex items-center gap-2 tabular-nums">
            <Meter ratio={progress.have / Math.max(1, progress.places)} color="currentColor" label={t("goal.title", { set })} className="h-1 min-w-0 flex-1" />
            {t("goal.of", { have: integer(progress.have), total: integer(progress.places) })}
          </div>
        )}
      </BinderCover>
    </AppLink>
  );
}

/** No collection to show. `elsewhere` when the others do not take the cards of the chosen game. */
export function NoCollections({ game, hasCards, elsewhere }: { game: Scope; hasCards: boolean; elsewhere: boolean }) {
  const t = useT("collections");
  const words = useT("common");
  const { create } = use(Around)!;
  const ofGame = game !== null && elsewhere;
  return (
    <Empty className="min-h-[45vh] border">
      <EmptyHeader>
        <EmptyMedia variant="icon">{hasCards ? <FolderPlusIcon /> : <PackageOpenIcon />}</EmptyMedia>
        <EmptyTitle>{ofGame ? t("none.ofGame", { game: words(`game.${game}`) }) : t("none.title")}</EmptyTitle>
        <EmptyDescription>{t(!hasCards ? "none.noCards" : ofGame ? "none.ofGameText" : "none.text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        {!hasCards && <AppLink href="/cards/add" className={buttonVariants()}>{words("action.add")}</AppLink>}
        <Button variant={hasCards ? "default" : "outline"} aria-haspopup="dialog" onClick={create}>{t("new")}</Button>
      </EmptyContent>
    </Empty>
  );
}
