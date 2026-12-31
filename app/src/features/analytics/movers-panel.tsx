"use client";
import { useState, type ReactNode } from "react";
import { Amount, Delta, Trend } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, widthOf, WordBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { GAME_COLOR, GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { Sparkline } from "@/components/charts/sparkline.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { movers } from "@/contracts/analytics.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { moneyIn } from "@/lib/money.ts";
import { versionWords } from "@/lib/version-words.ts";
import { Note } from "./note.tsx";
import type { PeriodShown } from "./period-control.tsx";

type Mover = OutputOf<typeof movers>["byAmount"]["up"][number];
type By = "amount" | "ratio";
const LISTS = "grid gap-x-10 gap-y-6 lg:grid-cols-2";
const ROW = "flex items-center gap-3 py-2.5";

/** The cards whose price moved most between the two days. */
export function MoversPanel({ byAmount, byRatio, minimum, period: { base, to } }: OutputOf<typeof movers> & { period: PeriodShown }) {
  const t = useT("analytics.movers");
  const { settings: { currency } } = useFrame();
  const { dayMedium } = useFormat();
  const language = useLanguage();
  const [by, setBy] = useState<By>("amount");
  const { up, down } = by === "amount" ? byAmount : byRatio;
  const none = up.length + down.length === 0;
  // A limit of the app and not an amount of the person, so it is never covered.
  const limit = minimum !== null && { min: moneyIn(language, currency).full(minimum), date: dayMedium(base) };
  return (
    <Panel
      title={t("title")}
      description={t("hint", { from: dayMedium(base), to: dayMedium(to) })}
      action={<Segmented<By> label={t("measure")} value={by} onChange={setBy} options={[{ value: "amount", label: t("money", { currency }) }, { value: "ratio", label: t("ratio") }]} />}
    >
      {none ? <Note>{limit ? t("none", limit) : t("noRate")}</Note> : (
        <>
          <div className={LISTS}>
            <Movers title={t("up")} none={t("noUp")}>{up.map((mover) => <Row key={mover.version.variantId} mover={mover} by={by} />)}</Movers>
            <Movers title={t("down")} none={t("noDown")}>{down.map((mover) => <Row key={mover.version.variantId} mover={mover} by={by} />)}</Movers>
          </div>
          {limit && <p className="mt-3 text-xs text-muted-foreground">{t("note", limit)}</p>}
        </>
      )}
    </Panel>
  );
}

function Movers({ title, none, children }: { title: string; none?: string; children: readonly ReactNode[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">{none}</p> : <ol className="mt-1 divide-y">{children}</ol>}
    </div>
  );
}

function Row({ mover: { printing, version, before, after, change, ratio, line }, by }: { mover: Mover; by: By }) {
  const language = useLanguage();
  const { change: percent } = useFormat();
  const plain = version.finish === "normal" && version.edition === "none" && version.detail === "" && version.size !== "jumbo";
  return (
    <li>
      <AppLink prefetch={false} href={`/cards/${printing.printingId}?variant=${version.variantId}`} className={`group ${ROW} rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50`}>
        <CardArt card={printing} size="small" className="w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <GameMark game={printing.game} className="size-3" />
            <span className="truncate group-hover:underline"><Name of={printing.name} /></span>
          </span>
          <span className="collector-line block truncate text-xs">{plain ? printing.code : `${printing.code} · ${versionWords(version, language)}`}</span>
        </span>
        <span className="hidden w-20 shrink-0 sm:block"><Sparkline values={line} color={GAME_COLOR[printing.game]} className="h-6" /></span>
        <span className="shrink-0 text-right text-sm tabular-nums sm:w-40">
          <span className="flex items-baseline justify-end gap-2">
            {by === "amount" ? (
              <><Trend value={change} className="font-medium" /><span className="text-xs text-muted-foreground">{percent(ratio)}</span></>
            ) : (
              <><Delta ratio={ratio} className="font-medium" /><Amount value={change} as="signed" className="text-xs text-muted-foreground" /></>
            )}
          </span>
          <span className="collector-line block text-xs"><Amount value={before} /> <span aria-hidden>→</span> <Amount value={after} /></span>
        </span>
      </AppLink>
    </li>
  );
}

/** Two lists of five, the most that are shown. */
export function MoversPanelBones() {
  const t = useT("analytics.movers");
  return (
    <Panel title={t("title")} description={<WordBone chars={38} />}>
      <div className={LISTS}>
        {(["up", "down"] as const).map((name) => (
          <Movers key={name} title={t(name)}>
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} aria-hidden className={ROW}>
                <CardBone className="w-9 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col gap-2"><Bone className="h-3.5" style={{ width: widthOf(i) }} /><Bone className="h-3 w-1/2" /></span>
                <Bone className="hidden h-6 w-20 shrink-0 sm:block" />
                <span className="flex shrink-0 flex-col items-end gap-2 sm:w-40"><Bone className="h-3.5 w-24" /><Bone className="h-3 w-28" /></span>
              </li>
            ))}
          </Movers>
        ))}
      </div>
      <p className="mt-3 text-xs"><WordBone chars={60} /></p>
    </Panel>
  );
}
