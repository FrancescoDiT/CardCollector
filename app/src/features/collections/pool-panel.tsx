"use client";
import { EstimateTag, LeftOut, TotalAmount } from "@/components/app/amount.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { SplitBar } from "@/components/charts/bars.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { Legend } from "@/components/charts/legend.tsx";
import type { pool } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";

type Games = OutputOf<typeof pool>["games"];
/** The numbers of the chosen game, or of all of them together. */
export function poolIn(games: Games, game: Scope) {
  const rows = games.filter((one) => game === null || one.game === game).map((one) => ({ ...one, free: one.owned - one.assigned }));
  const sum = (of: "owned" | "assigned" | "free") => rows.reduce((all, row) => all + row[of], 0);
  return { rows, owned: sum("owned"), assigned: sum("assigned"), free: sum("free") };
}

const FACTS = "grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4";
const LABEL = "text-xs text-muted-foreground";

/** All the copies of the person, and how many of them are in collections. */
export function PoolPanel({ game, games, inside }: { game: Scope } & OutputOf<typeof pool>) {
  const t = useT("collections");
  const words = useT("common.game");
  const { integer, share } = useFormat();
  const { rows, owned, assigned, free } = poolIn(games, game);
  const part = Math.round((assigned / Math.max(1, owned)) * 100) / 100; // rounded once, so the two parts are always 100% together
  const facts = [
    { label: t("pool.owned"), value: owned, part: null },
    { label: t("assigned"), value: assigned, part },
    { label: t("free"), value: free, part: 1 - part },
  ];
  const split = [
    { key: "assigned", label: t("assigned"), value: assigned, color: "var(--primary)" },
    { key: "free", label: t("free"), value: free, color: "color-mix(in oklab, var(--primary) 28%, var(--muted))" },
  ];
  return (
    <ChartPanel
      title={t("pool.title")}
      description={t("pool.rule")}
      table={{ head: [t("game"), t("pool.owned"), t("assigned"), t("free")], rows: rows.map((row) => [words(row.game), integer(row.owned), integer(row.assigned), integer(row.free)]) }}
    >
      <dl className={FACTS}>
        {facts.map(({ label, value, part }) => (
          <div key={label}>
            <dt className={LABEL}>{label}</dt>
            <dd className="mt-0.5 flex items-baseline gap-2 text-2xl font-semibold tabular-nums">
              {integer(value)}
              {part !== null && owned > 0 && <span className="text-sm font-normal text-muted-foreground">{share(part)}</span>}
            </dd>
          </div>
        ))}
        <div>
          <dt className={LABEL}>{t("pool.value")}</dt>
          <dd className="mt-0.5 flex flex-wrap items-center gap-x-2 text-2xl font-semibold tabular-nums">
            <TotalAmount total={inside} as="round" />
            {inside.priced > 0 && <EstimateTag className="font-normal" />}
          </dd>
        </div>
      </dl>
      <SplitBar className="mt-5" parts={split} label={t("pool.split", { assigned: integer(assigned), free: integer(free) })} />
      <div className="mt-2.5 flex flex-wrap justify-between gap-x-6 gap-y-1">
        <Legend items={split.map(({ label, color, value }) => ({ label, color, value: integer(value) }))} />
        <p className={LABEL}><LeftOut total={inside} /></p>
      </div>
    </ChartPanel>
  );
}

export function PoolBones() {
  const t = useT("collections");
  return (
    <Panel title={t("pool.title")} description={t("pool.rule")}>
      <dl className={FACTS}>
        {([["pool.owned", 4], ["assigned", 4], ["free", 4], ["pool.value", 6]] as const).map(([label, chars]) => (
          <div key={label}><dt className={LABEL}>{t(label)}</dt><dd className="mt-0.5 text-2xl"><WordBone chars={chars} /></dd></div>
        ))}
      </dl>
      <Bone className="mt-5 h-2 rounded-full" />
      <p className="mt-2.5 flex gap-x-4 text-xs text-muted-foreground"><span>{t("assigned")} <WordBone chars={3} /></span><span>{t("free")} <WordBone chars={3} /></span></p>
    </Panel>
  );
}
