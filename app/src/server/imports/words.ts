// The words of a file for what the app writes with a code: games, languages, conditions, finishes, editions, kinds (WU-52, step 5).
import "server-only";
import { CardLanguage, Condition, Edition, Finish, Game, MovementKind } from "@/contracts/values.ts";
import { TEXTS } from "@/i18n/texts.ts";
import { plain } from "@/lib/words.ts";

/** Only letters and digits, without accents and capital letters: "Yu-Gi-Oh!" is "yugioh", and "1ª edizione" is "1aedizione". Letters of every script stay. */
export const letters = (text: string) => plain(text.normalize("NFKC")).replace(/[^\p{L}\p{N}]/gu, "");

/** The code itself, the texts of the interface in both languages, so our own export comes back, and what other lists write. */
function wordsFor<Code extends string>(codes: readonly Code[], texts: "game" | "language" | "condition" | "finish" | "edition" | "kind", others: Partial<Record<Code, string>>): ReadonlyMap<string, Code> {
  const interfaces = Object.values(TEXTS).map(({ common }) => common[texts] as Partial<Record<Code, string>>);
  return new Map(codes.flatMap((code) =>
    [code, ...interfaces.map((words) => words[code] ?? ""), ...(others[code]?.split("|") ?? [])].map(letters).filter((word) => word !== "").map((word) => [word, code] as const)));
}

export const GAMES = wordsFor(Game.options, "game", { yugioh: "ygo", pokemon: "pkmn|pokemon tcg", magic: "mtg|magic the gathering" });

export const LANGUAGES = wordsFor(CardLanguage.options, "language", {
  it: "ita|italiana", en: "eng", de: "deu|ger|tedesca", fr: "fra|fre", es: "esp|spa|sp|spagnola", pt: "por|pt-br", ru: "rus|russa", ja: "jp|jpn", ko: "kor|kr",
  "zh-Hans": "zhs|zh-cn|cs|s-chinese|chinese simplified", "zh-Hant": "zht|zh-tw|ct|t-chinese|chinese traditional",
});

export const CONDITIONS = wordsFor(Condition.options, "condition", { MT: "m", EX: "exc", LP: "lightly played" });

export const FINISHES = wordsFor(Finish.options, "finish", {
  normal: "non foil", holo: "holographic|holofoil|olografica", reverse: "rev|reverse holo|reverse foil|reverse holofoil|holo reverse", etched: "etched foil|foil etched",
});

export const EDITIONS = wordsFor(Edition.options, "edition", {
  none: "nessuna", unlimited: "unl|unlimited edition|edizione illimitata", first: "1st|1a|prima|first edition|prima edizione", limited: "limited edition|edizione limitata",
});

export const KINDS = wordsFor(MovementKind.options, "kind", {
  purchase: "acquistata|acquistate|comprata|comprate|bought", pack: "booster|bustine", trade: "scambiata|scambiate", gift: "regalata|regalate",
  sale: "sold|venduta|vendute", loss: "lost|persa|perse",
});

/** In a column called "Foil" or "First edition". */
export const YES = new Set(["yes", "si", "true"]);
export const NO = new Set(["no", "false", "0"]);
