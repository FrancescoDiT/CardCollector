import { LangTag } from "@/components/cards/card-tile.tsx";
import { useLanguage } from "@/i18n/use-t.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Wish } from "./wish-name.ts";

/** Whether the version, the language and the condition can be any. */
export const isOpen = ({ variantId, shown, lang, condition }: Wish) => (variantId === null || shown.version === null) && lang === null && condition === null;

/** Version, language and condition, only the ones that were chosen. */
export function WishDetails({ wish: { variantId, shown, lang, condition } }: { wish: Wish }) {
  const language = useLanguage();
  return (
    <>
      {variantId !== null && shown.version && <span>{versionWords(shown.version, language)}</span>}
      {lang && <LangTag lang={lang} />}
      {condition && <span>{condition}</span>}
    </>
  );
}
