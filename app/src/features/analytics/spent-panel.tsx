"use client";
import { useState } from "react";
import { Amount, Delta, Price, useMoney } from "@/components/app/amount.tsx";
import { WordBone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { spent } from "@/contracts/analytics.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import { Figures } from "./figures.tsx";
import { Note } from "./note.tsx";
import { leftOut, SpentGames, SpentGamesBones, SpentSets, SpentSetsBones, type Spent } from "./spent-rows.tsx";

type By = "game" | "set";

/** What was paid for the copies still owned, against what they are worth. `now` is false for a period that ends before today. */
export function SpentPanel({ all, games, sets, otherSets, game, now }: OutputOf<typeof spent> & { game: Scope; now: boolean }) {
  const t = useT("analytics");
  const words = useT("common.game");
  const { integer } = useFormat();
  const { full, signed } = useMoney();
  const [chosen, setChosen] = useState<By>("game");
  const by = game ? "set" : chosen; // one game is only divided by expansion
  const hint = (n: number) => t(now ? "spent.hint" : "spent.hintOn", { n });
  const notes = (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>{t("spent.average")}</p>
      {all.notRecorded > 0 && <p>{t("spent.notRecorded", { n: all.notRecorded })}</p>}
      {all.copies > 0 && all.noPrice > 0 && <p>{t("spent.noPrice", { n: all.noPrice })}</p>}
    </div>
  );
  if (all.copies === 0) {
    return (
      <Panel title={t("spent.title")} description={all.noPrice > 0 && hint(all.noPrice)}>
        {all.noPrice > 0 ? (
          <Figures figures={[{ label: t("spent.paid"), value: <Amount value={all.noPricePaid} /> }, { label: t("spent.worth"), value: <Price value={null} className="font-normal" /> }]} />
        ) : <Note>{t("spent.none")}</Note>}
        <div className="mt-4">{notes}</div>
      </Panel>
    );
  }
  const cells = (row: Spent) => [integer(row.copies), integer(leftOut(row)), ...(row.copies > 0 ? [full(row.paid), full(row.worth), signed(row.difference)] : ["", "", ""])];
  const groups: [string, Spent][] = by === "game"
    ? games.map((row) => [words(row.game), row])
    : [...sets.map((row): [string, Spent] => [row.set.name.text, row]), ...(otherSets ? [[t("spent.others", { n: otherSets.sets }), otherSets] satisfies [string, Spent]] : [])];
  const table = {
    head: [t(`spent.${by}`), t("spent.copies"), t("spent.left"), t("spent.paid"), t("spent.worth"), t("spent.difference")],
    rows: [...groups, ...(groups.length > 1 ? [[t("total"), all] satisfies [string, Spent]] : [])].map(([name, row]) => [name, ...cells(row)]),
  };
  return (
    <ChartPanel
      title={t("spent.title")}
      description={hint(all.copies)}
      table={table}
      action={!game && <Segmented<By> label={t("mix.by")} value={by} onChange={setChosen} options={[{ value: "game", label: t("spent.game") }, { value: "set", label: t("spent.set") }]} />}
    >
      <Figures
        figures={[
          { label: t("spent.paid"), value: <Amount value={all.paid} /> },
          { label: t("spent.worth"), value: <Amount value={all.worth} /> },
          { label: t("spent.difference"), value: <><Amount value={all.difference} as="signed" /><Delta ratio={all.growth} className="text-sm font-medium" /></> },
        ]}
      />
      {by === "game" ? <SpentGames rows={games.filter(({ copies }) => copies > 0)} /> : <SpentSets rows={sets.filter(({ copies }) => copies > 0)} others={otherSets} />}
      {notes}
    </ChartPanel>
  );
}

export function SpentPanelBones({ game }: { game: Scope }) {
  const t = useT("analytics.spent");
  return (
    <Panel title={t("title")} description={<WordBone chars={36} />}>
      <Figures figures={(["paid", "worth", "difference"] as const).map((name) => ({ label: t(name), value: <WordBone chars={8} /> }))} />
      {game ? <SpentSetsBones /> : <SpentGamesBones />}
      <p className="text-xs text-muted-foreground">{t("average")}</p>
    </Panel>
  );
}
