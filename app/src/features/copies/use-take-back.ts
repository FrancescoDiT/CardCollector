import { toast } from "sonner";
import { undoChange } from "@/app/actions.ts";
import { languageHere, sayRefused } from "@/components/app/messages.ts";
import { sentenceOfNote } from "@/i18n/errors.ts";
import { useOnce, type Block } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";

/** The undo of a row, `const [takeBack, off] = useTakeBack(live, done)`. It stays off until `block` shows the list without the row. The undo of a message is `sayWithUndo`. */
export function useTakeBack(block: Block, done: () => void) {
  const send = useSender(undoChange);
  return useOnce(async (changeId: string) => {
    const answer = await send({ changeId });
    const notes = answer.ok ? answer.data.notes : answer.error.code === "alreadyUndone" ? answer.error.details.notes : null;
    if (notes === null) {
      sayRefused((answer as Extract<typeof answer, { ok: false }>).error);
      return answer;
    }
    for (const note of notes) toast(sentenceOfNote(note, languageHere()));
    done();
    return { ok: true };
  }, block);
}
