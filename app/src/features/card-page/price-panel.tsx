"use client";
import type { ReactNode } from "react";
import { Delta, EstimateTag, Price, useMoney } from "@/components/app/amount.tsx";
import { ChartBones, WordBone } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { moveRadio } from "@/components/app/segmented.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { AmountLine } from "@/components/charts/line-chart.tsx";
import { RangePicker } from "@/components/charts/range-picker.tsx";
import { prices, type head } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import { useScreen, useVersion } from "./screen.ts";

type Card = OutputOf<typeof head>;
type Priced = OutputOf<typeof prices>["versions"][number];

/** A single version has no border, and takes the same space. */
const TILE = "rounded-lg border py-3";
const UNDER_TILES = "mt-5 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2";
/** Takes the place of the chart when there is nothing to draw. */
const NO_CHART = "flex items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-balance text-muted-foreground";

export function PriceBones() {
  const t = useT("cardPage.price");
  const { days, chooseDays } = useScreen();
  return (
    <Panel title={t("title")}>
      <div className={cn(TILE, "border-transparent")}>
        <span className="block text-xs"><WordBone chars={10} /></span>
        <span className="mt-0.5 block text-2xl"><WordBone chars={7} /></span>
        <span className="block text-xs"><WordBone chars={14} /></span>
      </div>
      <div className={UNDER_TILES}><RangePicker value={days} onChange={chooseDays} /></div>
      <ChartBones height={224} className="mt-3" />
    </Panel>
  );
}

/** The price of each version, and the line of the one that is chosen. `drawn` is the first period, that the server has already read. */
export function PricePanel({ card: { printing, versions, firstVersion }, drawn }: { card: Card; drawn: Drawn<typeof prices> }) {
  const t = useT("cardPage.price");
  const language = useLanguage();
  const { dayMedium } = useFormat();
  const { full } = useMoney();
  const { printingId, days, chooseDays } = useScreen();
  const { data, error, old, again } = useLive(prices, { printingId, days }, drawn);
  const version = useVersion(versions, firstVersion);
  const priced = new Map((data ?? drawn.data).versions.map((one) => [one.variantId, one]));
  const { price, history } = priced.get(version.variantId) ?? { price: null, history: null };
  const label = versionWords(version, language);
  const owned = version.copies > 0;
  const chart = owned && price !== null && history !== null;
  const points = history?.points ?? [];
  return (
    <ChartPanel
      title={price === null ? t("title") : <span className="flex flex-wrap items-center gap-2">{t("title")} <EstimateTag /></span>}
      table={chart && points.length > 1 ? { head: [t("day"), t("of", { version: label })], rows: points.toReversed().map((point) => [dayMedium(point.day), full(point.price)]) } : null}
      above={
        <>
          <Versions versions={versions} chosen={version.variantId} priced={priced} />
          {chart && (
            <div className={UNDER_TILES}>
              <RangePicker value={days} onChange={chooseDays} />
              {points.length > 1 && <p className="text-xs text-muted-foreground tabular-nums">{t("range", { low: full(history.low), high: full(history.high) })}</p>}
            </div>
          )}
          {error && <Failed code={error.code} again={again} />}
        </>
      }
    >
      <div data-old={old || undefined} className="later">
        {!chart ? (
          // Lower than the chart on purpose: most cards of the catalogue are like this.
          <p className={cn(NO_CHART, "mt-5 min-h-24")}>{price === null ? <NoPrice /> : t(owned ? "notYet" : versions.some(({ copies }) => copies > 0) ? "notOwnedVersion" : "notOwned")}</p>
        ) : points.length > 1 ? (
          <AmountLine points={points.map(({ day, price: amount }) => ({ day, amount }))} color={GAME_COLOR[printing.game]} label={label} className="mt-3" />
        ) : (
          <p className={cn(NO_CHART, "mt-3 min-h-56")}>{t("first", { date: dayMedium(points[0]!.day) })}</p>
        )}
      </div>
    </ChartPanel>
  );
}

const NoPrice = () => useT("common.price")("noneHint");

function Versions({ versions, chosen, priced }: { versions: Card["versions"]; chosen: string; priced: ReadonlyMap<string, Priced> }) {
  const t = useT("cardPage.price");
  const language = useLanguage();
  const { choose } = useScreen();
  const tile = (version: Card["versions"][number]) => {
    const { price = null, history = null } = priced.get(version.variantId) ?? {};
    return (
      <>
        <span className="block text-xs text-muted-foreground">{versionWords(version, language)}</span>
        <Price value={price} className={cn("mt-0.5 block font-semibold", price === null ? "text-base font-normal" : "text-2xl")} />
        {history !== null && history.change !== null && <Change change={history.change} history={history} />}
      </>
    );
  };
  if (versions.length === 1) return <div className={cn(TILE, "border-transparent")}>{tile(versions[0]!)}</div>;
  return (
    <div role="radiogroup" aria-label={t("versions")} onKeyDown={moveRadio} className="flex flex-wrap gap-2">
      {versions.map((version) => {
        const here = version.variantId === chosen;
        return (
          <button
            key={version.variantId}
            type="button"
            role="radio"
            aria-checked={here}
            tabIndex={here ? 0 : -1}
            onClick={() => choose(version.variantId)}
            className={cn(
              TILE,
              "flex min-w-36 flex-1 flex-col px-3 text-left transition-colors outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-none",
              here && "border-primary bg-muted hover:border-primary",
            )}
          >
            {tile(version)}
          </button>
        );
      })}
    </div>
  );
}

/** How much the price has moved, and since when. The first point is not always the first day of the period. */
function Change({ change, history: { points, startsWith } }: { change: number; history: NonNullable<Priced["history"]> }): ReactNode {
  const t = useT("cardPage.price");
  const ranges = useT("common.range");
  const { dayMedium } = useFormat();
  const { days } = useScreen();
  const since = { period: t("in", { range: ranges(`${days}`) }), release: t("sinceRelease"), firstPrice: ranges("since", { date: dayMedium(points[0]!.day) }) };
  return <span className="block text-xs text-muted-foreground"><Delta ratio={change} className="font-medium" /> {since[startsWith]}</span>;
}
