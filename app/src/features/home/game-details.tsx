"use client";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { SetMark } from "@/components/cards/set-picture.tsx";
import { Meter, RankedBars, RankedBones } from "@/components/charts/bars.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { completion, rarities } from "@/contracts/overview.ts";
import type { Scope } from "@/lib/game.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";

const LINE = "mb-1.5 flex items-center gap-2 text-sm";
const Nearest = ({ children }: { children: ReactNode }) => <Panel title={useT("home.completion")("title")}>{children}</Panel>;

/** The expansions of the chosen game that are nearest to complete. */
export function Completion({ items }: OutputOf<typeof completion>) {
  const t = useT("home.completion");
  const { integer } = useFormat();
  if (items.length === 0) return <Nearest><p className="text-sm text-muted-foreground">{t("none")}</p></Nearest>;
  return (
    <Nearest>
      <ul className="flex flex-col gap-4">
        {items.map(({ progress: { have, places }, ...set }) => {
          const name = <><SetMark set={set} /><span className="truncate"><Name of={set.name} /></span></>;
          const of = t("of", { have: integer(have), places: integer(places) });
          return (
            <li key={set.setId}>
              <div className={LINE}>
                <AppLink prefetch={false} href={`/sets/${set.setId}`} className="flex min-w-0 items-center gap-2 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{name}</AppLink>
                <span className="collector-line ml-auto shrink-0 text-xs">{of}</span>
              </div>
              <Meter ratio={places > 0 ? have / places : 0} color={GAME_COLOR[set.game]} label={`${set.name.text}: ${of}`} />
            </li>
          );
        })}
      </ul>
    </Nearest>
  );
}

export const CompletionBones = () => (
  <Nearest>
    <div aria-hidden className="flex flex-col gap-4">
      {[16, 21, 13, 18, 15, 20, 14, 17].map((chars) => (
        <div key={chars}>
          <div className={LINE}><Bone className="size-5 shrink-0" /><span className="min-w-0 flex-1"><WordBone chars={chars} /></span><span className="text-xs"><WordBone chars={8} /></span></div>
          <Bone className="h-1.5 rounded-full" />
        </div>
      ))}
    </div>
  </Nearest>
);

const ByRarity = ({ children }: { children: ReactNode }) => <Panel title={useT("home.rarity")("title")}>{children}</Panel>;

export function Rarities({ items, game }: OutputOf<typeof rarities> & { game: NonNullable<Scope> }) {
  const t = useT("home.rarity");
  const { integer } = useFormat();
  return <ByRarity><RankedBars rows={items.map(({ name, copies }) => ({ key: name ?? "", label: name ?? t("none"), value: copies, text: integer(copies), color: GAME_COLOR[game] }))} /></ByRarity>;
}

export const RaritiesBones = () => <ByRarity><RankedBones rows={7} /></ByRarity>;
