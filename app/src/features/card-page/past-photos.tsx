"use client";
import type { z } from "zod";
import type { copies } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { LocalName } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Doors } from "./doors.ts";
import { PhotoList } from "./photo-list.tsx";
import { HOLDING, KindOfCopy } from "./row-parts.tsx";

/** The kinds of copy that are gone and still have photos. Only here they can be seen and deleted. No photo can be added. */
export function PastPhotos({ past, name, doors }: { past: OutputOf<typeof copies>["past"]; name: z.output<typeof LocalName>; doors: Doors }) {
  const t = useT("cardPage.photos");
  return (
    <section className="mt-8 border-t pt-(--space-pad)">
      <h3 className="text-sm font-semibold">{t("past")}</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{t("pastText")}</p>
      <ul className="divide-y">
        {past.map((one) => (
          <li key={one.holdingId} className={HOLDING}>
            <KindOfCopy of={one} />
            <div role="group" aria-label={t("title")} tabIndex={-1} className="flex flex-wrap items-center gap-2 outline-none"><PhotoList photos={one.photos} of={one} name={name} onRemove={doors.onRemovePhoto} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
