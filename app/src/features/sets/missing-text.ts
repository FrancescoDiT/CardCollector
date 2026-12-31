import type { OutputOf } from "@/contracts/core.ts";
import type { missing as missingChosen } from "@/contracts/custom-sets.ts";
import type { missing } from "@/contracts/sets.ts";
import type { Settings } from "@/contracts/settings.ts";
import { textsIn, type Language } from "@/i18n/texts.ts";
import { moneyIn } from "@/lib/money.ts";
import { versionWords } from "@/lib/version-words.ts";

type How = {
  /** The name of the set, with its code when it has one. */
  set: string;
  /** Each line is one version, and names it. Otherwise any version will do. */
  byVersion: boolean;
  withPrices: boolean;
  language: Language;
  currency: Settings["currency"];
};

type Line = { words: readonly (string | null | false)[]; lowest: string | null };
/** A message ready to paste: the set, then one line for each card. */
function textOf(all: readonly Line[], { set, byVersion, withPrices, language, currency }: How): string {
  const t = textsIn(language, "sets.copy");
  const { full } = moneyIn(language, currency); // also when the values are hidden: the person asks for the prices with the switch
  const lines = all.map(({ words, lowest }) => {
    const price = lowest === null ? t("noPrice") : byVersion ? full(lowest) : t("from", { price: full(lowest) });
    return [...words, withPrices && price].filter(Boolean).join(", ");
  });
  return [t("heading", { set, n: all.length }), ...lines].join("\n");
}

/** The missing cards of an expansion. */
export const missingText = ({ cards }: OutputOf<typeof missing>, how: How) =>
  textOf(cards.map(({ number, name, rarity, version, lowest }) => ({ words: [`${number} ${name.text}`, ...(how.byVersion ? [rarity, versionWords(version, how.language)] : [])], lowest })), how);

/** The missing cards of a custom set. They come from many expansions, so each line names its own. */
export const chosenText = ({ cards }: OutputOf<typeof missingChosen>, how: Omit<How, "byVersion">) =>
  textOf(cards.map(({ code, name, setName, rarity, lowest }) => ({ words: [`${code} ${name.text}`, setName.text, rarity], lowest })), { ...how, byVersion: false });
