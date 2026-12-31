"use client";
import { useState } from "react";
import { LeftOut, useMoney } from "@/components/app/amount.tsx";
import { GAME_COLOR, GameMark } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { RankedBars, RankedBones } from "@/components/charts/bars.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { Legend } from "@/components/charts/legend.tsx";
import { Game } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import { Note } from "./note.tsx";
import { useGroups, type Measure, type Mix, type Way } from "./use-groups.ts";

const REST = "color-mix(in oklab, var(--muted-foreground) 55%, transparent)";

/** How the binder is divided, in five ways, by copies or by value. */
export function MixPanel({ answer, scope }: { answer: Mix; scope: Scope }) {
  const t = useT("analytics.mix");
  const words = useT("common.game");
  const { integer, share } = useFormat();
  const { full } = useMoney();
  // The panel beside this one is divided by game already, so this one opens on the expansions.
  const [chosen, setWay] = useState<Way>("set");
  const [measure, setMeasure] = useState<Measure>("copies");
  const way = scope && chosen === "game" ? "set" : chosen;
  const { groups, rest } = useGroups(answer, way, measure);

  const written = (amount: number | string) => (measure === "copies" ? integer(Number(amount)) : full(String(amount)));
  const marked = scope === null; // with one game its mark on every row says nothing
  const withGame = marked && (way === "set" || way === "rarity"); // the names of these two do not say the game
  const games = Game.options.filter((game) => groups.some((group) => group.game === game));
  const restName = rest && t("rest", { n: integer(rest.groups) });
  const table = {
    head: [t(way), ...(withGame ? [t("game")] : []), t(measure), t("share")],
    rows: [
      ...groups.map(({ name, game, amount, share: part }) => [name, ...(withGame ? [game && words(game)] : []), written(amount), share(part)]),
      ...(rest ? [[restName, ...(withGame ? [""] : []), written(rest.amount), share(rest.share)]] : []),
    ],
  };
  return (
    <ChartPanel
      title={t("title")}
      table={groups.length > 0 ? table : null}
      action={<Segmented<Measure> label={t("measure")} value={measure} onChange={setMeasure} options={[{ value: "copies", label: t("copies") }, { value: "value", label: t("value") }]} />}
      above={<Ways scope={scope} value={way} onChange={setWay} />}
    >
      {groups.length === 0 ? <div className="mt-4"><Note>{t("none")}</Note></div> : (
        <>
          {withGame && games.length > 1 && <div className="mt-4"><Legend items={games.map((game) => ({ label: words(game), color: GAME_COLOR[game] }))} /></div>}
          <RankedBars
            className="mt-4"
            rows={[
              ...groups.map(({ key, name, lang, game, amount }) => ({
                key,
                label: (
                  <span className="flex items-center gap-1.5" title={name}>
                    {marked && game && <GameMark game={game} className="size-3 shrink-0" />}
                    <span className="truncate" lang={lang}>{name}</span>
                  </span>
                ),
                value: Number(amount),
                text: written(amount),
                color: (game ?? scope) ? GAME_COLOR[(game ?? scope)!] : undefined,
              })),
              ...(rest ? [{ key: "rest", label: <span className="text-muted-foreground">{restName}</span>, value: Number(rest.amount), text: written(rest.amount), color: REST }] : []),
            ]}
          />
          {measure === "value" && answer.unpriced > 0 && <p className="mt-4 text-xs text-muted-foreground"><LeftOut total={{ value: "0.00", priced: 0, unpriced: answer.unpriced }} /></p>}
        </>
      )}
    </ChartPanel>
  );
}

const Ways = ({ scope, value, onChange }: { scope: Scope; value: Way; onChange: (way: Way) => void }) => {
  const t = useT("analytics.mix");
  const ways: readonly Way[] = scope ? ["set", "rarity", "lang", "condition"] : ["game", "set", "rarity", "lang", "condition"];
  return <Segmented<Way> wrap label={t("by")} value={value} onChange={onChange} options={ways.map((way) => ({ value: way, label: t(way) }))} />;
};

export const MixPanelBones = ({ game }: { game: Scope }) => (
  <Panel title={useT("analytics.mix")("title")}><Ways scope={game} value="set" onChange={() => undefined} /><RankedBones rows={9} className="mt-4" /></Panel>
);
