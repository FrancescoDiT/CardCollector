import type { z } from "zod";
import type { Version } from "@/contracts/cards-in-common.ts";
import { TEXTS, type Language } from "@/i18n/texts.ts";

/**
 * The stamp and the pattern of a version in words: "winner|cosmos" is ["winner", "Cosmos"], and an empty `detail` gives nothing. The source writes them in its own
 * way, and only the common ones have a text in both languages. The others lose their hyphens.
 */
export function detailWords(detail: string, language: Language): string[] {
  const texts: Readonly<Record<string, string>> = TEXTS[language].common.stamp;
  return detail.split(/[|+]/).filter(Boolean).map((part) => (Object.hasOwn(texts, part) ? texts[part]! : part.replaceAll("-", " ")));
}

/** What tells a version from the others of the same card: "Reverse · Cosmos", "1st Edition". The normal finish is written only when there is nothing else. */
export function versionWords({ finish, edition, detail, size }: Pick<z.output<typeof Version>, "finish" | "edition" | "detail" | "size">, language: Language): string {
  const { common } = TEXTS[language];
  const others = [edition !== "none" && common.edition[edition], ...detailWords(detail, language), size === "jumbo" && common.jumbo].filter(Boolean);
  return [(finish !== "normal" || others.length === 0) && common.finish[finish], ...others].filter(Boolean).join(" · ");
}
