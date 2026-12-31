"use client";
// The pieces of a row of copies, for the row, for its placeholder and for the copies that are gone.
import type { ReactNode } from "react";
import { LangTag } from "@/components/cards/card-tile.tsx";
import type { copies } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { versionWords } from "@/lib/version-words.ts";

export type Holding = OutputOf<typeof copies>["holdings"][number];

export const HOLDING = "grid gap-x-6 gap-y-3 py-4 md:grid-cols-[minmax(11rem,1fr)_minmax(0,2.4fr)]";
export const AMOUNTS = "grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-[8rem_repeat(3,minmax(0,1fr))]";
export const WHERE = "grid gap-x-4 gap-y-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-center";

export function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm tabular-nums">{children}</dd>
    </div>
  );
}

/** A line of the grid `WHERE`. The keyboard stays in it when one of its buttons goes away (`useKeptFocus`). */
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span aria-hidden className="text-xs text-muted-foreground">{label}</span>
      <div role="group" aria-label={label} tabIndex={-1} className="min-w-0 outline-none max-sm:-mt-2">{children}</div>
    </>
  );
}

/** The language as it is written on a card. */
export const Lang = ({ of }: { of: Holding["lang"] }) => <span className="collector-line text-xs"><LangTag lang={of} /></span>;

/** What a kind of copy is. */
export function KindOfCopy({ of: { version, lang, condition } }: { of: Pick<Holding, "version" | "lang" | "condition"> }) {
  const conditions = useT("common.condition");
  const language = useLanguage();
  return (
    <div>
      <p className="flex items-baseline gap-2 text-sm font-semibold"><Lang of={lang} />{conditions(condition)}</p>
      <p className="text-sm text-muted-foreground">{versionWords(version, language)}</p>
    </div>
  );
}
