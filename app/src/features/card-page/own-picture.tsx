"use client";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import type { CardLanguage, Condition, LocalName } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { LargePhoto } from "./photo-image.tsx";
import { Lang } from "./row-parts.tsx";

export type OwnPhoto = { photoId: string; lang: z.output<typeof CardLanguage>; condition: z.output<typeof Condition> };

/** The photos of the owned copies, one at a time, in place of the picture of the catalogue. Each one says of which copy it is. */
export function OwnPicture({ photos, name }: { photos: readonly OwnPhoto[]; name: z.output<typeof LocalName> }) {
  const t = useT("cardPage.photos");
  const conditions = useT("common.condition");
  const { integer } = useFormat();
  const [wanted, setWanted] = useState(photos[0]!.photoId);
  const at = Math.max(0, photos.findIndex(({ photoId }) => photoId === wanted));
  const { photoId, lang, condition } = photos[at]!;
  const go = (by: number) => setWanted(photos[(at + by + photos.length) % photos.length]!.photoId);
  const several = photos.length > 1;
  return (
    <figure className="relative flex w-full flex-col items-center gap-3">
      <LargePhoto photoId={photoId} alt={t("of", { name: name.text })} className="max-h-[32rem] w-full rounded-xl object-contain" />
      <figcaption className="flex items-center gap-2 text-sm text-muted-foreground">
        {several && <Button variant="outline" size="icon-sm" aria-label={t("previous")} title={t("previous")} onClick={() => go(-1)}><ChevronLeftIcon /></Button>}
        <span aria-live="polite"><Lang of={lang} /> {conditions(condition)}{several && <span className="tabular-nums"> · {t("at", { i: integer(at + 1), n: integer(photos.length) })}</span>}</span>
        {several && <Button variant="outline" size="icon-sm" aria-label={t("next")} title={t("next")} onClick={() => go(1)}><ChevronRightIcon /></Button>}
      </figcaption>
    </figure>
  );
}
