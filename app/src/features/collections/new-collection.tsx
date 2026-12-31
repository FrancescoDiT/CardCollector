"use client";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Form } from "@/components/app/form.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Window, WindowFoot } from "@/components/app/window.tsx";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { create } from "@/contracts/collections.ts";
import { Game } from "@/contracts/values.ts";
import type { SetDoors } from "@/features/custom-sets/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { useGame, withGame } from "@/lib/game.ts";
import { cn } from "@/lib/utils.ts";
import { CollectionFields, NAME_FIELD, useDraft } from "./collection-form.tsx";
import type { Goal, OneGame } from "./limits.ts";

type Props = { onCreate: Action<typeof create>; setDoors: SetDoors; start?: Goal | null; onDone: () => void };

/** The window that makes a collection and then opens its page. `start` is the set that it completes, until the person takes it away. */
export function NewCollection({ open, onOpenChange, ...props }: Omit<Props, "onDone"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT("collections.form");
  return (
    <Window open={open} onOpenChange={onOpenChange} title={t("new")} description={t("newText")} className="sm:max-w-2xl">
      <NewForm {...props} onDone={() => onOpenChange(false)} />
    </Window>
  );
}

function NewForm({ onCreate, setDoors, start = null, onDone }: Props) {
  const t = useT("collections.form");
  const empty = useT("collections.cover")("empty");
  const router = useRouter();
  const send = useSender(onCreate);
  const scope = useGame();
  const draft = useDraft({ collectionId: null, name: null, description: "", hue: null, goal: start });
  const { goal, clean, nameError } = draft;
  // What the person has chosen. A set decides the games in its place, and gives this back when it goes away.
  const [locked, setLocked] = useState(scope !== null);
  const [choice, setChoice] = useState<OneGame | null>(scope);
  const own = locked ? choice : null;
  const games = goal ? goal.games : own ? [own] : [];
  const unchosen = !goal && locked && choice === null;
  const radios = useRef<HTMLDivElement>(null);

  const save = async () => {
    draft.setTried(true);
    if (!clean || nameError) return undefined;
    if (unchosen) return void radios.current?.querySelector<HTMLElement>("[role=radio]")?.focus();
    const answer = await send({ name: clean, description: draft.description, hue: draft.hue, takes: goal ? goal.choice : own ? { kind: "game", game: own } : { kind: "all" } });
    if (!answer.ok) return answer;
    const page = `/collections/${answer.data.collectionId}`;
    onDone();
    // All its places have to be in view, also when only one game is chosen.
    router.push(withGame(page, games.every((game) => game === scope) ? scope : null));
    sayWithUndo(t("created", { name: clean }), answer.changeId!, () => { if (location.pathname === page) router.replace(withGame("/collections", scope)); });
    return answer;
  };
  return (
    <Form onSend={save} at={{ nameTaken: NAME_FIELD }}>
      <CollectionFields
        draft={draft}
        setDoors={setDoors}
        game={own}
        games={games}
        top={[]}
        inside={empty}
        takes={<Lock goal={goal} locked={locked} onLock={setLocked} choice={choice} onChoose={setChoice} wrong={draft.tried && unchosen} radios={radios} />}
      />
      <WindowFoot send={t("create")} />
    </Form>
  );
}

/** The limit to one game. With a set it only says which one the set has decided. */
function Lock({ goal, locked, onLock, choice, onChoose, wrong, radios }: {
  goal: Goal | null;
  locked: boolean;
  onLock: (on: boolean) => void;
  choice: OneGame | null;
  onChoose: (game: OneGame) => void;
  wrong: boolean;
  radios: React.RefObject<HTMLDivElement | null>;
}) {
  const t = useT("collections.form");
  const words = useT("common.game");
  const id = useId();
  const game = goal ? (goal.games.length === 1 ? goal.games[0]! : null) : choice;
  const on = goal ? game !== null : locked;
  return (
    <div className="grid gap-3">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={id}>{t("lock")}</FieldLabel>
          <FieldDescription id={`${id}-text`} className="text-xs">{t(!goal ? "lockText" : game ? "takesSet" : "takesMixed")}</FieldDescription>
        </FieldContent>
        <Switch id={id} checked={on} disabled={goal !== null} onCheckedChange={onLock} aria-describedby={`${id}-text`} />
      </Field>
      {on && (
        <div ref={radios} className="flex flex-col gap-2">
          <fieldset disabled={goal !== null} className="contents">
            <Segmented
              wrap
              label={t("lockGame")}
              value={game}
              onChange={(next) => { if (next) onChoose(next); }}
              options={Game.options.map((value) => ({ value, label: <><GameMark game={value} className="size-3.5" />{words(value)}</> }))}
              className={cn("w-fit", goal && "opacity-60")}
            />
          </fieldset>
          {wrong && <FieldError>{t("lockRequired")}</FieldError>}
        </div>
      )}
    </div>
  );
}
