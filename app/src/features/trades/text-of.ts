import type { OutputOf } from "@/contracts/core.ts";
import type { text } from "@/contracts/trades.ts";
import type { Settings } from "@/contracts/settings.ts";
import { textsIn, type Language } from "@/i18n/texts.ts";
import { moneyIn } from "@/lib/money.ts";
import { versionWords } from "@/lib/version-words.ts";

/** The duplicates as a message ready to paste: the cards by game and set, one line for each language and condition. */
export function textOf({ sets, value }: OutputOf<typeof text>, { language, currency, withPrices }: { language: Language; currency: Settings["currency"]; withPrices: boolean }): string {
  const t = textsIn(language, "trades");
  const words = textsIn(language, "common");
  const { full } = moneyIn(language, currency); // also when the values are hidden: the person asks for the prices with the switch
  const blocks = sets.map(({ game, name: set, lines }) => {
    const rows = lines.map(({ copies, name, code, version, lang, condition, price }) => {
      const plain = version.finish === "normal" && version.edition === "none" && version.detail === "" && version.size === "standard";
      const priced = withPrices && (price === null ? t("textNoPrice") : t("each", { price: full(price) }));
      return [`${copies}x ${name.text}`, code, !plain && versionWords(version, language), lang.toUpperCase(), condition, priced].filter(Boolean).join(", ");
    });
    return [`${words(`game.${game}`)}, ${set.text}`, ...rows].join("\n");
  });
  const total = withPrices && value.priced > 0 && t("textTotal", { price: full(value.value) });
  return [t("textTitle", { copies: words("copies", { n: value.priced + value.unpriced }) }), ...blocks, total].filter(Boolean).join("\n\n");
}
