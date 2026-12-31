import { toast } from "sonner";
import { sentenceOf } from "@/i18n/errors.ts";
import type { Language } from "@/i18n/texts.ts";

/** The language of the page, for a message: it is not inside a component. */
export const languageHere = () => document.documentElement.lang as Language;

/** Says why a press was refused, where the control has no place of its own for the sentence. For a session that has ended and for an old page the shell says it. */
export function sayRefused(error: Parameters<typeof sentenceOf>[0]) {
  if (error.code !== "signedOut" && error.code !== "oldPage") toast.error(sentenceOf(error, languageHere()));
}
