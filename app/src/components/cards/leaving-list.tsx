"use client";
import type { z } from "zod";
import { Name } from "@/components/app/name.tsx";
import type { cardsDoNotFit } from "@/contracts/errors.ts";
import { useT } from "@/i18n/use-t.ts";
import { CopyLine } from "./code-line.tsx";

/** The copies that a change would send back to the pool, for the question before it. With more than one collection each one has its name. */
export function LeavingList({ leaving: { copies, collections } }: { leaving: z.output<typeof cardsDoNotFit> }) {
  const t = useT("collections.leave");
  const words = useT("common");
  const others = copies - collections.flatMap(({ rows }) => rows).reduce((sum, row) => sum + row.copies, 0);
  return (
    // It can take the focus, so the arrows scroll it.
    <div tabIndex={0} role="group" aria-label={t("list")} className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {collections.map(({ collectionId, name, rows }) => (
        <section key={collectionId} aria-label={name} className="not-first:border-t">
          {collections.length > 1 && <h3 className="pt-2.5 text-xs font-medium wrap-anywhere text-muted-foreground">{name}</h3>}
          <ul className="divide-y">
            {rows.map(({ holdingId, printing, copies: n, ...copy }) => (
              <li key={holdingId} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block font-medium"><Name of={printing.name} /></span>
                  <CopyLine copy={{ printing, ...copy }} />
                </span>
                <span className="shrink-0 text-xs tabular-nums">{words("copies", { n })}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {others > 0 && <p className="border-t py-2 text-xs text-muted-foreground">{t("more", { n: others })}</p>}
    </div>
  );
}
