"use client";
import { ChevronLeftIcon, ChevronRightIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import type { z } from "zod";
import { sayRefused } from "@/components/app/messages.ts";
import { useDayOf } from "@/components/app/moment.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Window } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import type { LocalName } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Doors } from "./doors.ts";
import { LargePhoto, SmallPhoto } from "./photo-image.tsx";
import type { Holding } from "./row-parts.tsx";

export const THUMBNAIL = "relative h-14 w-10 shrink-0 overflow-hidden rounded-md border bg-muted";
type PhotosProps = { photos: Holding["photos"]; of: Pick<Holding, "version" | "lang" | "condition">; name: z.output<typeof LocalName>; onRemove: Doors["onRemovePhoto"] };

/** The small photos of one kind of copy, and the window that shows one of them large. */
export function PhotoList({ photos, ...about }: PhotosProps) {
  const t = useT("cardPage.photos");
  const { integer } = useFormat();
  // The photo stays while the window closes, also when it has just been deleted.
  const [shown, setShown] = useState<{ photo: Holding["photos"][number]; open: boolean } | null>(null);
  return (
    <>
      {photos.map((photo, i) => (
        <button
          key={photo.photoId}
          type="button"
          aria-label={t("open", { i: integer(i + 1), n: integer(photos.length) })}
          onClick={() => setShown({ photo, open: true })}
          className={`${THUMBNAIL} outline-none hover:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/50`}
        >
          <SmallPhoto photoId={photo.photoId} />
        </button>
      ))}
      {shown && <PhotoWindow {...about} photos={photos} photo={shown.photo} open={shown.open} onShow={(photo) => setShown({ photo, open: true })} onClose={() => setShown({ ...shown, open: false })} />}
    </>
  );
}

function PhotoWindow({ photos, photo, of: { version, lang, condition }, name, open, onShow, onClose, onRemove }: PhotosProps & { photo: Holding["photos"][number]; open: boolean; onShow: (photo: Holding["photos"][number]) => void; onClose: () => void }) {
  const t = useT("cardPage.photos");
  const words = useT("common");
  const language = useLanguage();
  const { dayMedium, integer } = useFormat();
  const dayOf = useDayOf();
  const send = useSender(onRemove);
  const first = useRef<HTMLButtonElement>(null);
  const at = photos.findIndex(({ photoId }) => photoId === photo.photoId);
  const go = (by: number) => onShow(photos[(at + by + photos.length) % photos.length]!);
  const several = photos.length > 1 && at >= 0;
  const [remove, off] = useOnce(async () => {
    const answer = await send({ photoId: photo.photoId });
    if (answer.ok) {
      onClose(); // the undo is in the message, and the window would be over it
      sayWithUndo(t("deleted"), answer.changeId!);
    } else sayRefused(answer.error);
    return answer;
  }, useBlock());
  const arrows = ({ key }: KeyboardEvent) => {
    if (several && key === "ArrowLeft") go(-1);
    if (several && key === "ArrowRight") go(1);
  };
  return (
    <Window
      open={open}
      onOpenChange={onClose}
      onlyAsks
      first={first}
      title={at >= 0 ? t("at", { i: integer(at + 1), n: integer(photos.length) }) : t("title")}
      description={`${name.text}, ${words(`language.${lang}`)}, ${words(`condition.${condition}`)}, ${versionWords(version, language)}. ${t("added", { date: dayMedium(dayOf(photo.addedAt)) })}`}
      className="sm:max-w-2xl"
    >
      <div onKeyDown={arrows} className="flex flex-col gap-4">
        <div className="relative flex justify-center"><LargePhoto photoId={photo.photoId} alt={t("of", { name: name.text })} className="max-h-[65svh] max-w-full rounded-lg object-contain" /></div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {several && (
            <span className="flex items-center gap-2">
              <Button ref={first} variant="outline" size="icon" aria-label={t("previous")} title={t("previous")} onClick={() => go(-1)}><ChevronLeftIcon /></Button>
              <Button variant="outline" size="icon" aria-label={t("next")} title={t("next")} onClick={() => go(1)}><ChevronRightIcon /></Button>
            </span>
          )}
          <Button variant="destructive" className="ml-auto" aria-disabled={off || undefined} onClick={() => void remove()}><Trash2Icon />{t("delete")}</Button>
        </div>
      </div>
    </Window>
  );
}
