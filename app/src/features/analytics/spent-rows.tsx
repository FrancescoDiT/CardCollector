"use client";
import { useState, type ReactNode } from "react";
import { Amount, Delta } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GAME_COLOR, GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Button } from "@/components/ui/button";
import type { OutputOf } from "@/contracts/core.ts";
import type { spent } from "@/contracts/analytics.ts";
import { Game } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

type Answer = OutputOf<typeof spent>;
export type Spent = Answer["all"];

/** Copies of a group that are in no sum. */
export const leftOut = ({ notRecorded, noPrice }: Spent) => notRecorded + noPrice;

function Copies({ of, className }: { of: Spent; className?: string }) {
  const t = useT("analytics.spent");
  const words = useT("common");
  const { integer } = useFormat();
  return <span className={cn("collector-line truncate text-xs", className)}>{words("copies", { n: of.copies })}{leftOut(of) > 0 && `, ${t("leftOut", { n: integer(leftOut(of)) })}`}</span>;
}

const Difference = ({ of: { difference, growth } }: { of: Spent }) => (
  <span className="ml-auto flex shrink-0 items-baseline gap-2 tabular-nums"><Amount value={difference} as="signed" /><Delta ratio={growth} className="text-xs font-medium" /></span>
);

const GAMES = "my-5 flex flex-col gap-4";
const TITLE = "mb-1.5 flex items-center gap-2 text-sm max-sm:flex-wrap max-sm:gap-y-0.5";
/** On a phone the copies are under the name: beside it they would be cut. */
const UNDER = "max-sm:order-last max-sm:basis-full";
const BAR = "grid grid-cols-[3.25rem_1fr_5.5rem] items-center gap-2 text-xs";
const PAID = "color-mix(in oklab, var(--muted-foreground) 55%, transparent)";

/** Two bars for each game: what was paid, and what it is worth. */
export function SpentGames({ rows }: { rows: Answer["games"] }) {
  const t = useT("analytics.spent");
  const words = useT("common.game");
  const largest = Math.max(1e-9, ...rows.flatMap(({ paid, worth }) => [Number(paid), Number(worth)]));
  return (
    <ul className={GAMES}>
      {rows.map(({ game, ...row }) => (
        <li key={game}>
          <p className={TITLE}><GameMark game={game} /><span className="shrink-0">{words(game)}</span><Copies of={row} className={cn("min-w-0", UNDER)} /><Difference of={row} /></p>
          {(["paid", "worth"] as const).map((name) => (
            <div key={name} className={BAR}>
              <span className="text-muted-foreground">{t(name)}</span>
              <span aria-hidden className="block h-2.5 min-w-0.5 rounded-r-[4px]" style={{ width: `${(Number(row[name]) / largest) * 100}%`, background: name === "paid" ? PAID : GAME_COLOR[game] }} />
              <Amount value={row[name]} className="text-right" />
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

export function SpentGamesBones() {
  const t = useT("analytics.spent");
  const words = useT("common.game");
  return (
    <ul className={GAMES}>
      {Game.options.map((game) => (
        <li key={game}>
          <p className={TITLE}><GameMark game={game} /><span className="shrink-0">{words(game)}</span><span className="ml-auto"><WordBone chars={10} /></span><span className={cn("text-xs sm:hidden", UNDER)}><WordBone chars={16} /></span></p>
          {(["paid", "worth"] as const).map((name) => (
            <div key={name} className={BAR}><span className="text-muted-foreground">{t(name)}</span><Bone className="h-2.5 rounded-l-none rounded-r-[4px]" /><span className="text-right"><WordBone chars={8} /></span></div>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** Expansions open at the start. The others are behind a button. */
const FIRST = 6;

export function SpentSets({ rows, others }: { rows: Answer["sets"]; others: Answer["otherSets"] }) {
  const t = useT("analytics.spent");
  const { integer } = useFormat();
  const [open, setOpen] = useState(false);
  const long = rows.length > FIRST + 1; // a button for a single row would take the place of the row
  const shown = open || !long ? rows : rows.slice(0, FIRST);
  return (
    <div className="my-4">
      <ul className="divide-y">
        {shown.map(({ set, ...row }) => (
          <SetRow key={set.setId} of={row} name={(
            <>
              <GameMark game={set.game} className="size-3.5" />
              <AppLink prefetch={false} href={`/sets/${set.setId}`} title={set.name.text} className="min-w-0 truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"><Name of={set.name} /></AppLink>
            </>
          )} />
        ))}
        {shown.length === rows.length && others && others.copies > 0 && <SetRow of={others} name={<span className="pl-5.5 text-muted-foreground">{t("others", { n: others.sets })}</span>} />}
      </ul>
      {long && <Button variant="outline" size="sm" className="mt-2 w-full" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("less") : t("all", { n: integer(rows.length) })}</Button>}
    </div>
  );
}

const SetRow = ({ name, of }: { name: ReactNode; of: Spent }) => (
  <li className="py-2.5">
    <p className="flex items-center gap-2 text-sm">{name}<Difference of={of} /></p>
    <p className="collector-line mt-0.5 flex justify-between gap-3 pl-5.5 text-xs">
      <Copies of={of} />
      <span className="shrink-0"><Amount value={of.paid} /> <span aria-hidden>→</span> <Amount value={of.worth} /></span>
    </p>
  </li>
);

export const SpentSetsBones = () => (
  <ul aria-hidden className="my-4 divide-y">
    {[44, 36, 28, 44, 36, 28].map((width, i) => (
      <li key={i} className="py-2.5">
        <p className="flex h-5 items-center gap-2"><Bone className="size-3.5 rounded-full" /><Bone className="h-3.5" style={{ width: `${width}%` }} /><Bone className="ml-auto h-3.5 w-28" /></p>
        <p className="mt-0.5 flex h-4 items-center justify-between gap-3 pl-5.5"><Bone className="h-3 w-24" /><Bone className="h-3 w-32" /></p>
      </li>
    ))}
  </ul>
);
