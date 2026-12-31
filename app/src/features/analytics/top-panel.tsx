"use client";
import type { ReactNode } from "react";
import { Amount, useMoney } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, WordBone } from "@/components/app/bones.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { Meter } from "@/components/charts/bars.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { top } from "@/contracts/analytics.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";

/** Ten cards: a list on a phone, a row of five on a wider screen. */
const LIST = "mt-5 grid gap-x-3 gap-y-3 sm:grid-cols-5 sm:gap-y-5 xl:grid-cols-10";
const CARD = "flex items-center gap-3 sm:block";
const TEXTS = "flex min-w-0 flex-1 items-center gap-3 sm:mt-2 sm:block";

const Sentence = ({ share, children }: { share: ReactNode; children: ReactNode }) => (
  <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-3xl font-semibold tracking-tight">{share}</span><span className="text-sm text-muted-foreground">{children}</span></p>
);

/** The cards that hold most of the value, and how much of it. */
export function TopPanel({ items, cards, share, game }: OutputOf<typeof top> & { game: Scope }) {
  const t = useT("analytics");
  const { integer, share: percent } = useFormat();
  const { full } = useMoney();
  const n = integer(items.length);
  const all = cards === items.length;
  const part = percent(all ? share : Math.min(share, 0.99)); // "100%" is only for all the cards
  return (
    <ChartPanel
      title={t("top.title")}
      table={{
        head: [t("top.card"), t("mix.set"), t("mix.copies"), t("mix.value"), t("mix.share")],
        rows: items.map(({ printing, copies, value, share: ofCard }) => [printing.name.text, printing.set.name.text, integer(copies), full(value), percent(ofCard)]),
      }}
    >
      <Sentence share={part}>{cards === 1 ? t("top.one") : all ? t("top.all", { n }) : t("top.share", { n, total: integer(cards) })}</Sentence>
      <Meter ratio={share} label={t("top.meter")} color={game ? GAME_COLOR[game] : undefined} className="mt-3 h-2" />
      <ol className={LIST}>
        {items.map(({ printing, value, share: ofCard }, i) => (
          <li key={printing.printingId} className="min-w-0">
            <AppLink prefetch={false} href={`/cards/${printing.printingId}`} title={printing.name.text} className={`group ${CARD} rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50`}>
              <CardHover shiny className="w-11 shrink-0 sm:w-auto"><CardArt card={printing} /></CardHover>
              <span className={TEXTS}>
                <span className="block min-w-0 flex-1 truncate text-sm font-medium group-hover:underline sm:line-clamp-2 sm:min-h-8 sm:text-xs sm:whitespace-normal">
                  <span className="font-normal text-muted-foreground">{i + 1}</span> <Name of={printing.name} />
                </span>
                <Amount value={value} as="round" className="block w-16 text-right text-sm sm:w-auto sm:text-left sm:text-xs" />
                <span className="collector-line block w-10 text-right text-xs sm:w-auto sm:text-left">{percent(ofCard)}</span>
              </span>
            </AppLink>
          </li>
        ))}
      </ol>
    </ChartPanel>
  );
}

export function TopPanelBones() {
  const t = useT("analytics.top");
  return (
    <Panel title={t("title")}>
      <Sentence share={<WordBone chars={3} />}><WordBone chars={34} /></Sentence>
      <Bone className="mt-3 h-2 rounded-full" />
      <ol aria-hidden className={LIST}>
        {Array.from({ length: 10 }, (_, i) => (
          <li key={i} className={`min-w-0 ${CARD}`}>
            <CardBone className="w-11 shrink-0 sm:w-full" />
            <span className={TEXTS}>
              <span className="flex h-5 min-w-0 flex-1 items-center sm:h-8"><Bone className="h-3 w-4/5" /></span>
              <span className="flex h-5 w-16 items-center sm:h-4 sm:w-auto"><Bone className="h-3 w-full sm:w-3/5" /></span>
              <span className="flex h-4 w-10 items-center sm:w-auto"><Bone className="h-3 w-full sm:w-2/5" /></span>
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
