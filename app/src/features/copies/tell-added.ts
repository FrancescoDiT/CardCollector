import { languageHere } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { textsIn } from "@/i18n/texts.ts";
import { formatIn } from "@/lib/format.ts";
import { remember } from "./kept.ts";

/** After an addition: the list beside the form has it, and its message can take it back. `day` is null for today. `wish` when it has taken a wish off the list. */
export function tellAdded(changeId: string, { n, name, day, wish = false }: { n: number; name: string; day: string | null; wish?: boolean }) {
  const language = languageHere();
  const t = textsIn(language, "copies");
  const { dayLong, integer } = formatIn(language);
  const words = { n: integer(n), name };
  const text = day === null ? t(wish ? "wish.done" : "added", words) : t(wish ? "wish.donePast" : "addedPast", { ...words, date: dayLong(day) });
  remember(changeId);
  sayWithUndo(text, changeId);
}
