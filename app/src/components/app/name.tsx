"use client";
import type { z } from "zod";
import type { LocalName } from "@/contracts/values.ts";
import { useLanguage } from "@/i18n/use-t.ts";

/** The name of a card or of a set. When it is in another language than the page it says so, and a screen reader pronounces it well. */
export function Name({ of: { text, lang } }: { of: z.output<typeof LocalName> }) {
  return <span lang={lang === useLanguage() ? undefined : lang}>{text}</span>;
}
