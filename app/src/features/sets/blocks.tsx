import "server-only";
import { cache, type ComponentProps } from "react";
import { Later } from "@/components/app/later.tsx";
import type { Scope } from "@/lib/game.ts";
import { pageData } from "@/server/next.ts";
import * as sets from "@/server/sets/sets.ts";
import { ChecklistBones } from "./checklist.tsx";
import { questionOf, type Filters, type PartName, type Show } from "./choices.ts";
import { CompletionBones, CompletionPanel } from "./completion-panel.tsx";
import { ProgressPanel } from "./progress-panel.tsx";
import { ReleaseList } from "./release-list.tsx";
import { SetCards } from "./set-cards.tsx";
import { NotListed, SetHead, type SetFacts } from "./set-head.tsx";

// ---------- the list ----------

export async function Progress({ game }: { game: Scope }) {
  const input = { game, page: 1 };
  return <ProgressPanel key={game} drawn={{ input, data: await pageData((viewer) => sets.progress(viewer, input)) }} />;
}

export async function Releases({ game, filters, onRemind }: { game: Scope; filters: Filters } & Pick<ComponentProps<typeof ReleaseList>, "onRemind">) {
  const first = async (part: PartName) => {
    if (filters.part !== "all" && filters.part !== part) return undefined;
    const input = questionOf(game, filters, part);
    return { input, data: await pageData((viewer) => sets.list(viewer, input)) };
  };
  const [counts, coming, released] = await Promise.all([pageData((viewer) => sets.counts(viewer, { game })), first("coming"), first("released")]);
  return <ReleaseList counts={counts} drawn={{ coming, released }} onRemind={onRemind} />;
}

// ---------- the page of a set ----------

/** Both blocks of the page need it, and it is read once for each request. */
const factsOf = cache((setId: string) => pageData((viewer) => sets.one(viewer, { setId })));

export const Head = async ({ setId, onRemind }: { setId: string } & Pick<ComponentProps<typeof SetHead>, "onRemind">) => <SetHead set={await factsOf(setId)} onRemind={onRemind} />;

type Asked = { countBy: "place" | "version"; show: Show };
type Doors = Pick<ComponentProps<typeof SetCards>, "wishDoors" | "onWishMissing">;

/** The completion and the cards. A set that is only announced has none. */
export async function Cards({ setId, ...asked }: { setId: string } & Asked & Doors) {
  const set = await factsOf(setId);
  const { places, unknown } = set.progress;
  if (places === unknown) return <NotListed releasedOn={set.releasedOn} />;
  const notes = [unknown > 0, asked.countBy === "version" || set.codes].filter(Boolean).length;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Later block={Completion({ set, countBy: asked.countBy })} fallback={<CompletionBones notes={notes} />} />
      <Later block={List({ set, ...asked })} fallback={<ChecklistBones />} />
    </div>
  );
}

async function Completion({ set, countBy }: { set: SetFacts } & Pick<Asked, "countBy">) {
  const input = { setId: set.setId, countBy };
  return <CompletionPanel set={set} drawn={{ input, data: await pageData((viewer) => sets.completion(viewer, input)) }} />;
}

async function List({ set, countBy, show, ...doors }: { set: SetFacts } & Asked & Doors) {
  const input = { setId: set.setId, countBy, show, page: 1 };
  return <SetCards set={set} drawn={{ input, data: await pageData((viewer) => sets.checklist(viewer, input)) }} {...doors} />;
}
