"use client";
import type { ReactNode } from "react";
import { useFormat, useT } from "@/i18n/use-t.ts";

type Blocks = Record<"headline" | "value" | "added" | "kinds" | "movers" | "spent" | "mix" | "top", ReactNode> & {
  /** In place of what happened in the period. */
  oneDay?: ReactNode;
  /** In place of what was owned at its end. */
  none?: ReactNode;
};

/** The order of the page, for its blocks and for their placeholders. `to` is the last day when it is not today. */
export function Layout({ to, blocks: { headline, oneDay, value, added, kinds, movers, none, spent, mix, top } }: { to: string | null; blocks: Blocks }) {
  const t = useT("analytics.owned");
  const { dayMedium } = useFormat();
  return (
    <div className="flex flex-col gap-(--space-gap)">
      {headline}
      {oneDay || (
        <>
          {value}
          <div className="grid gap-(--space-gap) lg:grid-cols-5 lg:*:first:col-span-3 lg:*:last:col-span-2">{added}{kinds}</div>
          {movers}
        </>
      )}
      <h2 className="title-wide mt-4 text-xl font-semibold">{to === null ? t("now") : t("on", { date: dayMedium(to) })}</h2>
      {none || (
        <>
          <div className="grid gap-(--space-gap) lg:grid-cols-2">{spent}{mix}</div>
          {top}
        </>
      )}
    </div>
  );
}
