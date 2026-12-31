"use client";
// What the window that makes a collection and the one that changes it have in common.
import { useState, type ReactNode } from "react";
import type { z } from "zod";
import { TextField } from "@/components/app/form.tsx";
import { moveRadio } from "@/components/app/segmented.tsx";
import { Field, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import { names } from "@/contracts/collections.ts";
import { CustomSetWindow, sayOfSet, type MadeSet, type SetDoors } from "@/features/custom-sets/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useLive } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { BinderCover } from "./cover.tsx";
import { COVER_HUES, type Goal, type OneGame } from "./limits.ts";
import { hueStyle } from "./marks.tsx";
import { SetPicker } from "./set-picker.tsx";

const NAME_LENGTH = 40;
export const NAME_FIELD = "collection-name";
export const SET_FIELD = "collection-set";

const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

type Start = { collectionId: string | null; name: string | null; description: string; hue: number | null; goal: Goal | null };
/** What is written in the window. Until somebody writes a name, a new collection has the one of its set, and its colour is the first that no other one has. */
export function useDraft({ collectionId, ...start }: Start) {
  const t = useT("collections.form");
  const [typed, setTyped] = useState(start.name);
  const [description, setDescription] = useState(start.description);
  const [hue, setHue] = useState(start.hue);
  const [goal, setGoal] = useState(start.goal);
  const [tried, setTried] = useState(false);
  // As they were when the window opened: while it goes away, the new collection is not another one with the same name.
  const { data } = useLive(names, {});
  const [known, setKnown] = useState(data);
  if (known === null && data) setKnown(data);
  const others = (known?.collections ?? []).filter((one) => one.collectionId !== collectionId);
  const taken = (name: string) => others.some((one) => same(one.name, name));
  const suggested = collectionId === null && goal ? goal.name.slice(0, NAME_LENGTH).trim() : "";
  const name = typed ?? (taken(suggested) ? "" : suggested);
  const clean = name.trim();
  return {
    name, setName: setTyped, clean, description, setDescription, goal,
    hue: hue ?? COVER_HUES.find((one) => others.every((other) => other.hue !== one)) ?? COVER_HUES[0], setHue,
    setGoal: (next: Goal | null) => {
      setGoal(next);
      if (collectionId === null && !clean) setTyped(null);
    },
    /** For the undo of a custom set that was made from here. */
    dropSet: (customSetId: string) => setGoal((now) => (now?.choice.kind === "customSet" && now.choice.customSetId === customSetId ? null : now)),
    nameError: taken(name) && clean ? t("nameTaken") : tried && !clean ? t("nameRequired") : undefined,
    tried, setTried,
  };
}
type Draft = ReturnType<typeof useDraft>;

const Optional = ({ children }: { children: ReactNode }) => <> <span className="font-normal text-muted-foreground">{children}</span></>;

/** The fields, with the cover beside them where there is room. `game` keeps only the sets of one game, and `takes` is the field of the accepted cards. A new custom set starts with the cards of `collectionId`. */
export function CollectionFields({ collectionId = null, draft, setDoors, game, games, top, inside, takes }: {
  collectionId?: string | null;
  draft: Draft;
  setDoors: SetDoors;
  game: OneGame | null;
  /** The games of the only cards that it would take. */
  games: readonly OneGame[];
  /** The cards on the cover. */
  top: readonly z.output<typeof PrintingBrief>[];
  /** Printed on the cover. */
  inside: ReactNode;
  takes: ReactNode;
}) {
  const t = useT("collections.form");
  const newSet = useT("customSets");
  const { name, clean, setName, nameError, description, setDescription, goal, setGoal, hue } = draft;
  const [making, setMaking] = useState(false);
  const [newName, setNewName] = useState("");
  const made = ({ customSetId, ...set }: MadeSet, changeId: string) => {
    setGoal({ choice: { kind: "customSet", customSetId }, ...set });
    sayOfSet(customSetId, newSet("created", { name: set.name }), changeId, () => draft.dropSet(customSetId));
  };
  return (
    <div className="grid gap-6 sm:grid-cols-[1fr_12.5rem]">
      <div className="flex min-w-0 flex-col gap-5">
        <TextField id={NAME_FIELD} label={t("name")} value={name} onChange={setName} error={nameError} placeholder={t("nameExample")} maxLength={NAME_LENGTH} autoComplete="off" required />
        <Field>
          <FieldLabel htmlFor="collection-description"><span>{t("description")}<Optional>{t("optional")}</Optional></span></FieldLabel>
          <Textarea id="collection-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t("descriptionExample")} maxLength={160} />
        </Field>
        <Field>
          <FieldLabel htmlFor={SET_FIELD}><span>{t("set")}<Optional>{t("optional")}</Optional></span></FieldLabel>
          <SetPicker id={SET_FIELD} goal={goal} game={game} onChange={setGoal} onNew={(words) => { setNewName(words); setMaking(true); }} describedBy="collection-set-text" />
          <FieldDescription id="collection-set-text" aria-live="polite" className="text-xs">{goal ? t("setOn", { n: goal.cards }) : t("setOff")}</FieldDescription>
        </Field>
        {takes}
        <Hues hue={hue} onChoose={draft.setHue} />
      </div>
      <div aria-hidden className="hidden sm:block">
        <BinderCover name={clean || t("untitled")} hue={hue} games={games} custom={goal?.choice.kind === "customSet"} top={top}>{inside}</BinderCover>
      </div>
      <CustomSetWindow open={making} onOpenChange={setMaking} from={collectionId === null ? { kind: "nothing" } : { kind: "collection", collectionId }} name={newName} doors={setDoors} onCreated={made} />
    </div>
  );
}

function Hues({ hue, onChoose }: { hue: number; onChoose: (hue: number) => void }) {
  const t = useT("collections");
  // A collection of an import can have a colour that the window does not offer.
  const stop = COVER_HUES.some((one) => one === hue) ? hue : COVER_HUES[0];
  return (
    <Field>
      <FieldTitle>{t("form.hue")}</FieldTitle>
      <div role="radiogroup" aria-label={t("form.hue")} onKeyDown={moveRadio} className="flex flex-wrap gap-2">
        {COVER_HUES.map((one) => (
          <button
            key={one}
            type="button"
            role="radio"
            aria-checked={one === hue}
            tabIndex={one === stop ? 0 : -1}
            aria-label={t(`hue.${one}`)}
            title={t(`hue.${one}`)}
            onClick={() => onChoose(one)}
            style={hueStyle(one)}
            className={cn(
              "size-8 rounded-full border-2 border-popover bg-[oklch(0.72_0.085_var(--h))] outline-none focus-visible:ring-3 focus-visible:ring-ring/60 dark:bg-[oklch(0.55_0.085_var(--h))]",
              one === hue && "ring-2 ring-foreground",
            )}
          />
        ))}
      </div>
    </Field>
  );
}
