"use client";
import { useState } from "react";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { otherPrintings } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useT } from "@/i18n/use-t.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { MoreButton } from "./more-button.tsx";
import { useScreen } from "./screen.ts";

type Other = OutputOf<typeof otherPrintings>["items"][number];
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-4";

/** The same card in another set, number or rarity. */
export function OthersPanel({ drawn }: { drawn: Drawn<typeof otherPrintings> }) {
  const t = useT("cardPage.others");
  const { printingId } = useScreen();
  const live = useLive(otherPrintings, { printingId, page: 1 }, drawn);
  const [open, setOpen] = useState(1);
  const { items, total } = live.data ?? drawn.data;
  return (
    <Panel title={t("title")}>
      {live.error && <Failed code={live.error.code} again={live.again} />}
      {total === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : (
        // Some cards of Yu-Gi-Oh! have more than seventy. Beside the movements they scroll by themselves, with room for the frame of the one that has the keyboard.
        <div className="lg:-m-1.5 lg:max-h-[38rem] lg:overflow-y-auto lg:p-1.5 lg:[scrollbar-width:thin]">
          <ul className={GRID}>
            {items.map((one) => <OtherCard key={one.printing.printingId} other={one} />)}
            {Array.from({ length: open - 1 }, (_, i) => <OnePage key={i} page={i + 2} />)}
          </ul>
          <MoreButton total={total} shown={open} onMore={() => setOpen(open + 1)} />
        </div>
      )}
    </Panel>
  );
}

function OnePage({ page }: { page: number }) {
  const { printingId } = useScreen();
  const { data, error, again } = useLive(otherPrintings, { printingId, page });
  if (error) return <li className="col-span-full"><Failed code={error.code} again={again} /></li>;
  return data ? data.items.map((one) => <OtherCard key={one.printing.printingId} other={one} />) : <CardBones />;
}

function OtherCard({ other: { printing, price, copies } }: { other: Other }) {
  const t = useT("cardPage.others");
  const words = useT("common");
  const { printingId, rarity, code } = printing;
  return (
    <li className="min-w-0">
      <AppLink prefetch={false} href={`/cards/${printingId}`} className="block rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
        <CardHover shiny={(rarity?.tier ?? 1) >= 4}><CardArt card={printing} dimmed={copies === 0} /></CardHover>
        <span className="mt-2 block truncate text-sm font-medium" title={printing.set.name.text}>{rarity?.name ?? printing.set.name.text}</span>
        <span className="collector-line block truncate text-xs">{code}</span>
        <span className="flex flex-wrap justify-between gap-x-2 text-xs"><Price value={price} /><span className="text-muted-foreground">{copies > 0 ? words("copies", { n: copies }) : t("none")}</span></span>
      </AppLink>
    </li>
  );
}

const CardBones = () => [0, 1].map((card) => (
  <li key={card} aria-hidden>
    <CardBone />
    <div className="mt-2 flex flex-col gap-1.5 py-1"><Bone className="h-3.5 w-4/5" /><Bone className="h-3 w-3/5" /><Bone className="h-2.5 w-full" /></div>
  </li>
));

export function OthersBones() {
  const t = useT("cardPage.others");
  return <Panel title={t("title")}><ul className={GRID}><CardBones /></ul></Panel>;
}
