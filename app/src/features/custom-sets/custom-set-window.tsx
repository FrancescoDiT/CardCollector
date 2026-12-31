"use client";
import { useRef, useState, type Ref } from "react";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Question, Window } from "@/components/app/window.tsx";
import type { InputOf, OutputOf } from "@/contracts/core.ts";
import { draft, type create, type update } from "@/contracts/custom-sets.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import type { Card } from "./card-list.ts";
import { SetForm } from "./set-form.tsx";

export type SetDoors = { onCreate: Action<typeof create>; onUpdate: Action<typeof update> };
/** A set that the window has just made, as the choice of a set to complete needs it. */
export type MadeSet = OutputOf<typeof create> & { name: string; games: readonly Card["game"][]; cards: number };
/** What the window opens with. */
export type From = InputOf<typeof draft>["from"];
export type Opened = {
  from: From;
  /** The first name of a new set. */
  name?: string;
  doors: SetDoors;
  onCreated?: (made: MadeSet, changeId: string) => void;
};
/** True when closing would lose something. */
export type Handle = { changed: boolean };

/** Makes a custom set, or changes one. It asks before it closes with something that nobody has saved. */
export function CustomSetWindow({ open, onOpenChange, ...opened }: Opened & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT("customSets");
  const form = useRef<Handle>(null);
  const [asking, setAsking] = useState(false);
  const isNew = opened.from.kind !== "customSet";
  // A save that was already on its way can close the window while the question is open.
  const close = () => { setAsking(false); onOpenChange(false); };
  return (
    <Window
      open={open}
      onOpenChange={(next) => { if (!next && form.current?.changed) setAsking(true); else onOpenChange(next); }}
      title={t(isNew ? "new" : "window.edit")}
      description={t("window.text")}
      className="flex h-svh max-h-none max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:max-w-none md:h-[min(46rem,calc(100svh-2rem))] md:max-w-[min(64rem,calc(100%-2rem))] md:rounded-xl [&>[data-slot=dialog-header]]:shrink-0 [&>[data-slot=dialog-header]]:p-4 [&>[data-slot=dialog-header]]:pr-12"
    >
      <Draft ref={form} {...opened} onDone={close} />
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t("discard.title")}
        text={t(isNew ? "discard.textNew" : "discard.text")}
        no={t("discard.back")}
        yes={t("discard.yes")}
        onYes={async () => { close(); return { ok: true }; }}
      />
    </Window>
  );
}

/** Only the first answer counts: what happens behind the window does not change what the person is writing. */
function Draft({ from, ...props }: Opened & { ref: Ref<Handle>; onDone: () => void }) {
  const [first, setFirst] = useState<OutputOf<typeof draft> | null>(null);
  const { data, error, again } = useLive(draft, first ? null : { from });
  if (data && !first) setFirst(data);
  const known = first ?? data;
  if (known) return <SetForm {...props} first={known} customSetId={from.kind === "customSet" ? from.customSetId : null} />;
  return <div className="min-h-0 flex-1 overflow-hidden px-4">{error ? <Failed code={error.code} again={again} /> : <Waiting><DraftBones /></Waiting>}</div>;
}

const DraftBones = () => (
  <div aria-hidden className="grid gap-6">
    <div className="grid gap-4 sm:grid-cols-2"><Bone className="h-9" /><Bone className="h-9" /></div>
    <div className="grid grid-cols-3 gap-2 md:ml-auto md:w-80">{Array.from({ length: 9 }, (_, i) => <CardBone key={i} />)}</div>
  </div>
);
