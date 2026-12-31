"use client";
import { BellPlusIcon, HeartIcon, HeartPlusIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { createContext, use, useLayoutEffect, useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { WordBone } from "@/components/app/bones.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { OutputOf } from "@/contracts/core.ts";
import type { counts as contract } from "@/contracts/wishes.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import type { Scope } from "@/lib/game.ts";
import { NewAlertWindow } from "./alert-window.tsx";
import { tabIn, TABS, type Tab } from "./choices.ts";
import type { AlertDoors, WishDoors } from "./doors.ts";
import { NewWishWindow } from "./wish-window.tsx";

type Counts = OutputOf<typeof contract>;
type Screen = { tab: Tab; create: () => void; tell: (counts: Counts) => void };
const Around = createContext<Screen | null>(null);

/** The wishes and the price alerts. `counts`, `wishes` and `alerts` are blocks of the server, each one with its own time. */
export function WishlistScreen({ game, counts, wishes, alerts, wishDoors, alertDoors }: Record<"counts" | Tab, ReactNode> & { game: Scope; wishDoors: WishDoors; alertDoors: AlertDoors }) {
  const t = useT("wishlist");
  const { integer } = useFormat();
  const tab = tabIn(useSearchParams().get("tab"));
  const [known, tell] = useState<Counts | null>(null);
  const [adding, setAdding] = useState<Tab | null>(null);
  const window = (kind: Tab) => ({ open: adding === kind, onOpenChange: (open: boolean) => setAdding(open ? kind : null) });
  const create = () => setAdding(tab);
  return (
    <Around value={{ tab, create, tell }}>
      <Page>
        <PageHeader title={<span className="flex items-center gap-3">{game && <GameMark game={game} className="size-6" />}{t("title")}</span>}>
          {/* An empty tab has the same button in the middle of the page. */}
          {known?.[tab].here !== 0 && <CreateButton />}
        </PageHeader>
        <Tabs value={tab} onValueChange={(next: Tab) => changeAddress({ tab: next === "wishes" ? null : next, page: null })} className="gap-(--space-gap)">
          <TabsList aria-label={t("tabs")}>
            {TABS.map((value) => (
              <TabsTrigger key={value} value={value} className="px-3 text-muted-foreground">
                {t(value)}
                <span className="font-normal tabular-nums">{known ? integer(known[value].here) : <WordBone chars={2} />}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          {counts}
          <TabsContent value="wishes">{wishes}</TabsContent>
          <TabsContent value="alerts">{alerts}</TabsContent>
        </Tabs>
        <PricesNote />
        <NewWishWindow {...window("wishes")} onAdd={wishDoors.onAdd} />
        <NewAlertWindow {...window("alerts")} doors={alertDoors} />
      </Page>
    </Around>
  );
}

/** Gives the numbers of the server to the tabs and to the header, which are outside every block. */
export function Tell({ counts }: { counts: Counts }) {
  const { tell } = use(Around)!;
  useLayoutEffect(() => tell(counts), [counts, tell]);
  return null;
}

function CreateButton() {
  const t = useT("wishlist");
  const { tab, create } = use(Around)!;
  return <Button aria-haspopup="dialog" onClick={create}>{tab === "wishes" ? <HeartPlusIcon /> : <BellPlusIcon />}{t(tab === "wishes" ? "wish.new" : "alert.new")}</Button>;
}

/** An empty tab. `elsewhere` when only the chosen game has none. */
export function Nothing({ of, game, elsewhere }: { of: Tab; game: Scope; elsewhere: boolean }) {
  const t = useT("wishlist.none");
  const words = useT("common.game");
  const { choose } = useGameChoice();
  const some = game !== null && elsewhere;
  return (
    <Empty className="min-h-[45vh] border">
      <EmptyHeader>
        <EmptyMedia variant="icon">{of === "wishes" ? <HeartIcon /> : <BellPlusIcon />}</EmptyMedia>
        <EmptyTitle>{some ? t(`${of}Of`, { game: words(game) }) : t(of)}</EmptyTitle>
        <EmptyDescription>{t(some ? "elsewhere" : `${of}Text`)}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        <CreateButton />
        {some && <Button variant="outline" onClick={() => choose(null)}>{words("showAll")}</Button>}
      </EmptyContent>
    </Empty>
  );
}
