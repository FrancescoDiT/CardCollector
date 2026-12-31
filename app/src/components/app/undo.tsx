"use client";
import { toast } from "sonner";
import { undoChange } from "@/app/actions.ts";
import type { undo } from "@/contracts/changes.ts";
import { sentenceOf, sentenceOfNote } from "@/i18n/errors.ts";
import { textsIn } from "@/i18n/texts.ts";
import { sender, UNSURE, type Answer } from "@/lib/calls.ts";
import { languageHere } from "./messages.ts";

const STAYS = [...UNSURE, "signedOut"];

/**
 * The message of a change that can be taken back. The press does not close it. After a yes it closes, and what did not come back as it was has a message of
 * its own (`notes`). `alreadyUndone` is a yes too: the answer of the first press was lost, or the change was taken back from another window. After a clear
 * refusal its sentence takes the place of the message. After an answer that says nothing sure, or when the session has ended, the message stays with the
 * sentence and its button until the person presses or closes it. The next press sends the same number, so the change is taken back once.
 * `done` is for a screen that has something of its own to do after a yes. `also` is a second button, for a page that can go on from what was just done. Such a
 * page takes its message away when it goes away: `toast.dismiss` of what this gives back.
 */
export function sayWithUndo(text: string, changeId: string, done?: () => void, also?: { label: string; onClick: () => void }) {
  const send = sender(undoChange);
  let open = false;
  const press = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (open) return;
    open = true;
    show(text, true); // its time would take it away before the answer
    const answer: Answer<typeof undo> = await send({ changeId });
    open = false;
    const language = languageHere();
    const notes = answer.ok ? answer.data.notes : answer.error.code === "alreadyUndone" ? answer.error.details.notes : null;
    if (!answer.ok && STAYS.includes(answer.error.code)) return show(`${text}. ${sentenceOf(answer.error, language)}`, true);
    toast.dismiss(id);
    if (notes === null) return void toast(sentenceOf((answer as { error: { code: string } }).error, language));
    for (const note of notes) toast(sentenceOfNote(note, language));
    done?.();
  };
  const show = (words: string, stays: boolean) => void toast(words, { id, duration: stays ? Infinity : 10_000, closeButton: stays, cancel: also, action: { label: textsIn(languageHere(), "common.action")("undo"), onClick: press } });
  const id = `undo-${changeId}`;
  show(text, false);
  return id;
}
