import { useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "use-intl/react";
import { formatIn } from "@/lib/format.ts";
import { elided } from "./elided.ts";
import { sentenceOf } from "./errors.ts";
import type { Part } from "./texts.ts";

/** The texts of a feature in the language of the person: `const t = useT("common")`, then `t("copies", { n: 3 })`. */
export function useT<const Of extends Part>(part: Of) {
  const t = useTranslations(part);
  const language = useLocale();
  return useMemo(() => elided(t, language), [t, language]);
}

/** The language of the interface right now, also right after somebody has chosen another one. */
export const useLanguage = useLocale;

/** Numbers and days: `useFormat().dayLong(day)`. The amounts are in components/app/amount.tsx, and a moment is `MomentText`. */
export const useFormat = () => formatIn(useLocale());

/** The sentence of a refusal: `const sentence = useSentence()`, then `sentence(answer.error)`. */
export function useSentence() {
  const language = useLocale();
  return useCallback((error: Parameters<typeof sentenceOf>[0]) => sentenceOf(error, language), [language]);
}
