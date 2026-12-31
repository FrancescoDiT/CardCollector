// The texts of the interface. A text is written in ICU: `{n, plural, one {# copy} other {# copies}}`. An apostrophe before a brace is doubled,
// "dell''{name}", because ICU reads a single one as a quote.
// A screen of the browser calls `useT("cards")` (use-t.ts), a block of the server `await getT("cards")` (get-t.ts), and what is neither, like the
// words of a file, `textsIn(language, "cards")`.
import { createTranslator, type NamespaceKeys, type NestedKeyOf } from "use-intl/core";
import type { z } from "zod";
import type { InterfaceLanguage } from "@/contracts/values.ts";
import { en } from "./en/index.ts";
import { elided } from "./elided.ts";
import { it } from "./it/index.ts";

type Texts = typeof en;
export type Language = z.output<typeof InterfaceLanguage>;
/** A feature, or a part of one: "cards", "cards.filters". */
export type Part = NamespaceKeys<Texts, NestedKeyOf<Texts>>;

declare module "use-intl/core" {
  interface AppConfig {
    Locale: Language;
    Messages: Texts;
  }
}

/** The English texts give the type of both languages: `Same` keeps the keys equal, and a test the values in braces. */
export const TEXTS: Readonly<Record<Language, Texts>> = { en, it: it as Texts };

/** `const t = textsIn("it", "common")`, then `t("copies", { n: 3 })`. */
export const textsIn = <const Of extends Part>(language: Language, part: Of) => elided(createTranslator({ locale: language, messages: TEXTS[language], namespace: part }), language);
