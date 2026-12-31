"use client";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { completion } from "@/contracts/sets.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import type { Drawn } from "@/lib/live.tsx";
import { cardsIn } from "./choices.ts";
import { CompletionStats, CompletionStatsBones, type Counted } from "./completion.tsx";
import { useAsAnswered, useLiveBlock } from "./live-block.ts";
import type { SetFacts } from "./set-head.tsx";

const NOTES = "mt-5 flex flex-col gap-1 border-t pt-4 text-xs text-muted-foreground";

/** A place is a number of the set. In Yu-Gi-Oh! it is a card, because an old one has several codes in the same set. */
export const placeOf = (game: SetFacts["game"]): Counted => (game === "yugioh" ? "card" : "number");

/** The completion of an expansion, with the choice of what a place is. The list of the cards follows the same choice. */
export function CompletionPanel({ set: { setId, game, codes }, drawn }: { set: Pick<SetFacts, "setId" | "game" | "codes">; drawn: Drawn<typeof completion> }) {
  const t = useT("sets");
  const { list, integer } = useFormat();
  const { countBy } = cardsIn(Object.fromEntries(useSearchParams()));
  const live = useLiveBlock(completion, { setId, countBy }, drawn);
  const { data, old, error, again } = live;
  const { progress, value, cost, severalRarities } = data ?? drawn.data;
  const place = placeOf(game);
  const byPlace = useAsAnswered(countBy, live) === "place";
  const notes: ReactNode[] = [
    byPlace && codes && t("note.codes", { n: integer(codes.count), prefixes: list(codes.prefixes) }),
    progress.unknown > 0 && t("note.unknown", { n: progress.unknown }),
    byPlace ? severalRarities && t("note.rarities") : t("note.versions"),
  ].filter(Boolean);
  return (
    <Panel
      title={t("completion.title")}
      action={
        <Segmented
          label={t("count.label")}
          value={countBy}
          onChange={(next) => changeAddress({ count: next === "place" ? null : next, page: null })}
          options={[{ value: "place", label: t(`count.${place}`) }, { value: "version", label: t("count.version") }]}
        />
      }
    >
      {error && <Failed code={error.code} again={again} />}
      <div data-old={old || undefined} className="later">
        <CompletionStats progress={progress} value={value} cost={cost} counted={byPlace ? place : "version"} color={GAME_COLOR[game]} />
        {notes.length > 0 && <div className={NOTES}>{notes.map((note, i) => <p key={i}>{note}</p>)}</div>}
      </div>
    </Panel>
  );
}

/** `notes` is how many lines the set is known to have below its numbers. */
export const CompletionBones = ({ notes = 0 }: { notes?: number }) => (
  <Panel title={useT("sets.completion")("title")} action={<Bone className="h-8 w-52" />}>
    <CompletionStatsBones />
    {notes > 0 && <div aria-hidden className={NOTES}>{Array.from({ length: notes }, (_, i) => <p key={i}><WordBone chars={60} /></p>)}</div>}
  </Panel>
);
