import { toast } from "sonner";
import { sayWithUndo } from "@/components/app/undo.tsx";

const messages = new Map<string, string>();

/** `sayWithUndo` for a change of a custom set. Only the last change of a set can be taken back, so its message takes the place of the one before. */
export function sayOfSet(customSetId: string, text: string, changeId: string, done?: () => void) {
  const before = messages.get(customSetId);
  if (before) toast.dismiss(before);
  messages.set(customSetId, sayWithUndo(text, changeId, done));
}
