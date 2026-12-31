import { codeExample } from "@/components/cards/card-search.tsx";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import type { QuickLine } from "@/lib/quick-entry.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Verdict } from "./judge-line.ts";

/** Lines that work with cards of the real catalogue, to teach how one is written. */
export const examplesFor = (game: Scope) =>
  ({
    all: ["LOB-005 x3 it nm", "MEW 199 en 14/02/2025", "HOB 247 foil x2"],
    yugioh: ["LOB-005 x3 it nm", "RA05-057 super", "LOB-124 1a ex 14/02/2025"],
    pokemon: ["MEW 199 en", "MEW 25 reverse x4 14/02/2025", "MEW 9 x2 it"],
    magic: ["HOB 247 foil x2", "FIN 86 it 02/08/2026", "ECL 110 en ex"],
  })[game ?? "all"];

/** Why a line stops, in one sentence. */
export function useVerdictWords() {
  const t = useT("copies.quick");
  const day = useT("copies.day");
  const words = useT("common");
  const language = useLanguage();
  return (verdict: Exclude<Verdict, { kind: "add" }>, { code, finish, edition }: QuickLine, game: Scope): string => {
    const example = codeExample(game);
    switch (verdict.why) {
      case "noNumber": return t("noNumber", { example });
      case "unknownSet": return t("unknownSet", { code: code!.set, example });
      case "unknownNumber": return t("unknownNumber", { code: code!.set, number: code!.number! });
      case "early": return day("early");
      case "unknownWords": return t("unknownWords", { words: verdict.words.join(", ") });
      case "noVersion": {
        const asked = [finish && words(`finish.${finish}`), edition && edition !== "none" && words(`edition.${edition}`)].filter(Boolean).join(" · ");
        return t("noVersion", { version: asked, versions: verdict.card.versions.map((one) => versionWords(one, language)).join(", ") });
      }
      case "manyRarities":
      case "manyCards": return t(verdict.why, { n: String(verdict.cards.length) });
      case "otherGame": return t("otherGame", { game: words(`game.${verdict.cards[0]!.game}`) });
      default: return t(verdict.why);
    }
  };
}
