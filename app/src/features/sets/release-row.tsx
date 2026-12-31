"use client";
import type { z } from "zod";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { SetLogo } from "@/components/cards/set-picture.tsx";
import { Badge } from "@/components/ui/badge";
import type { remind, SetRow as Shape } from "@/contracts/sets.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { useRelease } from "@/components/cards/use-release.ts";
import { ReminderButton } from "./reminder-button.tsx";

export type SetRow = z.output<typeof Shape>;

const ROW = "relative ml-2.5 flex min-w-0 items-center gap-3 rounded-lg px-2 py-2.5";
/** The link covers its row, which can also hold a button. */
export const WHOLE_ROW = "outline-none after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50";

/** The point on the line of the months: hollow for a set to come. */
const Dot = ({ future }: { future: boolean }) => (
  <span aria-hidden className={cn("absolute top-1/2 -left-[15.5px] size-2.5 -translate-y-1/2 rounded-full border-2 border-muted-foreground", future ? "bg-card" : "bg-muted-foreground")} />
);

export function ReleaseRow({ set, onRemind }: { set: SetRow; onRemind: Action<typeof remind> }) {
  const t = useT("sets");
  const words = useT("common.game");
  const { integer } = useFormat();
  const { isOut, isNew, day, when } = useRelease(set.releasedOn);
  const { have, places } = set.progress;
  return (
    <li className={cn(ROW, "hover:bg-muted/60")}>
      <Dot future={!isOut} />
      <GameMark game={set.game} />
      <span className="sr-only">{words(set.game)}</span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm">
          <AppLink prefetch={false} href={`/sets/${set.setId}`} title={set.name.text} className={cn("truncate font-medium", WHOLE_ROW)}><Name of={set.name} /></AppLink>
          {isNew && <Badge>{t("new")}</Badge>}
        </p>
        <p className="collector-line text-xs">
          {set.code && <><span className="font-semibold">{set.code}</span> · </>}
          {t(isOut ? "cards" : "cardsSoFar", { n: places })}
          {have > 0 && <span className="text-foreground"> · {t("owned", { n: integer(have) })}</span>}
        </p>
        <p className={cn("mt-0.5 text-xs @2xl:hidden", isOut ? "text-muted-foreground" : "font-medium")}>
          {when}
          {!isOut && day && <span className="font-normal text-muted-foreground"> · {day}</span>}
        </p>
      </div>
      {/* Without a picture the box stays, so the columns are in line. The code is already on the left. */}
      <span className="hidden h-7 w-16 shrink-0 @lg:block">{(set.logo || set.symbol) && <SetLogo set={set} className="size-full object-right" />}</span>
      <p className="hidden w-36 shrink-0 text-right text-xs @2xl:block">
        <span className={cn("block", isOut ? "text-muted-foreground" : "font-medium")}>{when}</span>
        {!isOut && day && <span className="block text-muted-foreground">{day}</span>}
      </p>
      {!isOut && <ReminderButton set={set} onRemind={onRemind} short className="relative z-10" />}
    </li>
  );
}

export const RowBones = ({ rows, future }: { rows: number; future: boolean }) => Array.from({ length: rows }, (_, i) => (
  <li key={i} className={ROW}>
    <Dot future={future} />
    <Bone className="size-4 shrink-0 rounded-full" />
    <div className="min-w-0 flex-1">
      <p className="text-sm"><WordBone chars={[18, 24, 15][i % 3]} /></p>
      <p className="text-xs"><WordBone chars={20} /></p>
      <p className="mt-0.5 text-xs @2xl:hidden"><WordBone chars={16} /></p>
    </div>
    <Bone className="hidden h-7 w-16 shrink-0 @lg:block" />
    <p className="hidden w-36 shrink-0 text-right text-xs @2xl:block"><WordBone chars={16} /></p>
    {future && <Bone className="h-7 w-9 shrink-0 @2xl:w-24" />}
  </li>
));
