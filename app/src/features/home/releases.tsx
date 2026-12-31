"use client";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { releases } from "@/contracts/overview.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { daysFrom } from "@/lib/format.ts";
import { cn } from "@/lib/utils.ts";
import { NameBones } from "./name-bones.tsx";
import { ViewAll } from "./view-all.tsx";

/** With `wide` the panel is alone in its row: four boxes in a line, with the date under the name. */
type Width = { wide?: boolean };
const listOf = (wide: boolean) => (wide ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "-my-2 divide-y");
const boxOf = (wide: boolean) => cn("min-w-0", wide && "rounded-lg border p-3");
const textOf = (wide: boolean) => cn("flex min-w-0 flex-1", wide ? "flex-col gap-1" : "items-center gap-3");
const ROW = "flex items-center gap-3 py-2.5";

function Expansions({ children }: { children: ReactNode }) {
  const t = useT("home.releases");
  return <Panel title={t("title")} action={<ViewAll href="/sets" />}>{children}</Panel>;
}

/** The last expansions that came out and the next ones, by date. */
export function Releases({ out, coming, wide = false }: OutputOf<typeof releases> & Width) {
  const t = useT("home.releases");
  const each = wide ? 4 : 3;
  const sets = [...out.slice(0, each).reverse(), ...coming.slice(0, each)];
  if (sets.length === 0) return <Expansions><p className="text-sm text-muted-foreground">{t("none")}</p></Expansions>;
  return <Expansions><ul className={listOf(wide)}>{sets.map((set) => <li key={set.setId} className={boxOf(wide)}><Release set={set} wide={wide} /></li>)}</ul></Expansions>;
}

function Release({ set: { setId, game, code, name, cards, releasedOn }, wide }: { set: OutputOf<typeof releases>["out"][number]; wide: boolean }) {
  const t = useT("home.releases");
  const words = useT("common");
  const { today } = useFrame();
  const { dayShort } = useFormat();
  const days = releasedOn === null ? 0 : daysFrom(today, releasedOn);
  const content = (
    <>
      <GameMark game={game} />
      <span className={textOf(wide)}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium"><Name of={name} /></span>
          <span className="collector-line block text-xs">{[code, cards && t(days > 0 ? "soFar" : "cards", { n: cards })].filter(Boolean).join(" · ")}</span>
        </span>
        {releasedOn && (
          <span className={cn("shrink-0 text-xs", days > 0 ? "font-medium" : "text-muted-foreground")}>{days >= 0 ? words("outIn", { days }) : words("outSince", { date: dayShort(releasedOn) })}</span>
        )}
      </span>
    </>
  );
  return <AppLink prefetch={false} href={`/sets/${setId}`} className={cn(ROW, "rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50")}>{content}</AppLink>;
}

export const ReleasesBones = ({ wide = false }: Width) => (
  <Expansions>
    <div aria-hidden className={listOf(wide)}>
      {Array.from({ length: wide ? 8 : 6 }, (_, i) => (
        <div key={i} className={boxOf(wide)}>
          <div className={ROW}><Bone className="size-4 shrink-0 rounded-full" /><span className={textOf(wide)}><NameBones i={i} /><span className="block text-xs"><WordBone chars={12} /></span></span></div>
        </div>
      ))}
    </div>
  </Expansions>
);
