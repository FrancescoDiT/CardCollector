"use client";
import { useState } from "react";
import type { z } from "zod";
import { Form } from "@/components/app/form.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Question, Window, WindowFoot } from "@/components/app/window.tsx";
import { LeavingList } from "@/components/cards/leaving-list.tsx";
import { Field, FieldDescription, FieldTitle } from "@/components/ui/field";
import { preview } from "@/contracts/collections.ts";
import type { cardsDoNotFit } from "@/contracts/errors.ts";
import { useT } from "@/i18n/use-t.ts";
import { useSender } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { CollectionFields, NAME_FIELD, useDraft } from "./collection-form.tsx";
import { goalOf, type OneGame } from "./limits.ts";
import { allOrSome, GameMarks } from "./marks.tsx";
import { useScreen, type One } from "./screen.ts";

type Props = { collection: One; onDone: () => void };

/** The window that changes a collection. */
export function EditCollection({ open, onOpenChange, ...props }: Omit<Props, "onDone"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT("collections.form");
  return (
    <Window open={open} onOpenChange={onOpenChange} title={t("edit")} description={t("editText")} className="sm:max-w-2xl">
      <EditForm {...props} onDone={() => onOpenChange(false)} />
    </Window>
  );
}

function EditForm({ collection, onDone }: Props) {
  const { collectionId, name, description, hue, takes, goal: progress } = collection;
  const t = useT("collections");
  const words = useT("common");
  const { doors, decideAgain } = useScreen();
  const send = useSender(doors.onUpdate);
  const [before] = useState(() => goalOf(takes, progress?.whole.places ?? 0));
  const draft = useDraft({ collectionId, name, description, hue, goal: before });
  const { goal, clean, nameError } = draft;
  // Without a set the limit to one game stays. A custom set leaves none.
  const own = takes.kind === "game" ? takes.game : null;
  const left = takes.kind === "set" ? takes.set.game : own;
  const games = goal ? goal.games : left ? [left] : [];
  const changed = JSON.stringify(goal?.choice) !== JSON.stringify(before?.choice);
  const cover = useLive(preview, { collectionId, completes: goal?.choice ?? null }).data;
  const [leaving, setLeaving] = useState<z.output<typeof cardsDoNotFit> | null>(null);
  const [asking, setAsking] = useState(false);

  /** `agreed` is how many copies the person lets go. */
  const save = async (agreed = 0) => {
    draft.setTried(true);
    if (!clean || nameError) return undefined;
    const answer = await send({
      collectionId,
      ...(clean !== name && { name: clean }),
      ...(draft.description.trim() !== description && { description: draft.description }),
      ...(draft.hue !== hue && { hue: draft.hue }),
      ...(changed && { completes: goal?.choice ?? null }),
      leaving: agreed,
    });
    if (!answer.ok && answer.error.code === "cardsDoNotFit") {
      setLeaving(answer.error.details);
      setAsking(true);
      return undefined;
    }
    if (!answer.ok) return answer;
    setAsking(false);
    onDone();
    const { copies } = answer.data;
    if (changed) decideAgain();
    const said = !changed ? t("saved.changes", { name: clean }) : !goal ? t("saved.noSet", { name: clean }) : t(copies > 0 ? "saved.setCopies" : "saved.set", { name: clean, set: goal.name, n: copies });
    if (answer.changeId) sayWithUndo(said, answer.changeId, changed ? decideAgain : undefined);
    return answer;
  };
  return (
    <>
      <Form onSend={() => save()} at={{ nameTaken: NAME_FIELD }}>
        <CollectionFields
          collectionId={collectionId}
          draft={draft}
          setDoors={doors.setDoors}
          game={own}
          games={games}
          top={cover?.top ?? []}
          inside={cover && (cover.copies > 0 ? words("copies", { n: cover.copies }) : t("cover.empty"))}
          takes={<Takes games={games} mixed={goal !== null && goal.games.length > 1} why={goal ? (goal.games.length === 1 ? "takesSet" : "takesMixed") : left ? "takesFixed" : "takesOpen"} />}
        />
        <WindowFoot send={words("action.save")} />
      </Form>
      {/* Outside the form: what is confirmed in this window would also send it. */}
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t("leave.title", { n: leaving?.copies ?? 0 })}
        text={t("leave.text", { n: leaving?.copies ?? 0, set: goal?.name ?? "" })}
        yes={t("leave.yes", { n: leaving?.copies ?? 0 })}
        onYes={() => save(leaving!.copies)}
      >
        {leaving && <LeavingList leaving={leaving} />}
      </Question>
    </>
  );
}

/** Which cards it takes. The limit to one game was chosen when it was made. */
function Takes({ games, mixed, why }: { games: readonly OneGame[]; mixed: boolean; why: "takesSet" | "takesMixed" | "takesFixed" | "takesOpen" }) {
  const t = useT("collections");
  const words = useT("common.game");
  return (
    <Field>
      <FieldTitle>{t("form.takes")}</FieldTitle>
      <p className="flex items-center gap-2 text-sm">
        <GameMarks games={allOrSome(games)} />
        {games.length === 1 ? t("form.lockOn", { game: words(games[0]!) }) : mixed ? t("detail.takesSet") : words("all")}
      </p>
      <FieldDescription className="text-xs">{t(`form.${why}`)}</FieldDescription>
    </Field>
  );
}
