"use client";
import { useState } from "react";
import { useMoney } from "@/components/app/amount.tsx";
import { ChartBones } from "@/components/app/bones.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { Legend } from "@/components/charts/legend.tsx";
import { ValueChart } from "@/components/charts/value-chart.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { value } from "@/contracts/analytics.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import { Note } from "./note.tsx";

type Answer = OutputOf<typeof value>;
type Lines = "total" | "games";

/** The value of each evening, in total or with a line for each game that has prices. */
export function ValuePanel({ points, games, gamesWithoutPrices, game, hasPrices }: Answer & { game: Scope; hasPrices: boolean }) {
  const t = useT("analytics");
  const words = useT("common");
  const { dayMedium, list } = useFormat();
  const { full } = useMoney();
  const [lines, setLines] = useState<Lines>("total");
  const canSplit = game === null && games.length > 1;
  const split = canSplit && lines === "games";
  const written = (amount: string | null | undefined) => (amount == null ? words("price.none") : full(amount));
  const nameOf = (one: NonNullable<Scope>) => words(`game.${one}`);
  const isOld = ({ oldPrices, total }: Answer["points"][number]) => oldPrices && total !== null;
  const old = points.filter(isOld).length;
  const table = {
    head: [t("day"), ...(split ? [...games.map(nameOf), t("total")] : [words("value")])],
    rows: points.toReversed().map((point) => [
      <>{dayMedium(point.day)}{isOld(point) && <span className="block text-xs text-muted-foreground">{words("chart.oldPrices")}</span>}</>,
      ...(split ? games.map((one) => written(point[one])) : []),
      written(point.total),
    ]),
  };
  // Before its first card a game was worth zero, also a game without prices.
  if (!hasPrices || points.every(({ total }) => total === null)) return <Panel title={t("value.title")}><Note>{t("value.none")}</Note></Panel>;
  return (
    <ChartPanel
      title={t("value.title")}
      table={table}
      action={canSplit && (
        <Segmented<Lines> label={t("value.lines")} value={lines} onChange={setLines} options={[{ value: "total", label: t("total") }, { value: "games", label: t("value.byGame") }]} />
      )}
    >
      {split && <div className="mb-3"><Legend items={games.map((one) => ({ label: nameOf(one), color: GAME_COLOR[one], value: written(points.at(-1)?.[one]) }))} /></div>}
      <ValueChart
        points={points.map((point) => ({ day: point.day, old: isOld(point), values: split ? games.map((one) => point[one]) : [point.total] }))}
        lines={split ? games.map((one) => ({ label: nameOf(one), color: GAME_COLOR[one] })) : [{ label: words("value"), color: game ? GAME_COLOR[game] : "var(--primary)" }]}
        className="h-72"
      />
      <div className="mt-3 flex flex-col gap-1 text-xs text-muted-foreground empty:hidden">
        {split && gamesWithoutPrices.length > 0 && <p>{t("value.missing", { n: gamesWithoutPrices.length, games: list(gamesWithoutPrices.map(nameOf)) })}</p>}
        {old > 0 && <p>{t("value.old", { n: old })}</p>}
      </div>
    </ChartPanel>
  );
}

export const ValuePanelBones = () => <Panel title={useT("analytics.value")("title")}><ChartBones height={288} /></Panel>;
