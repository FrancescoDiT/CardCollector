"use client";
import { ArchiveIcon, MapPinIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { RowBones } from "@/components/app/bones.tsx";
import { FormField } from "@/components/app/fields.tsx";
import { Refused, SendButton } from "@/components/app/form.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import type { selection } from "@/contracts/cards.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { list, type PlaceBrief } from "@/contracts/places.ts";
import type { HoldingId } from "@/contracts/values.ts";
import { PlaceForm, PlaceIcon } from "@/features/places/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { useScreen } from "./screen.ts";

type Place = z.output<typeof PlaceBrief>;
export type Moves = {
  /** The whole selection. The server leaves out what cannot go. */
  holdingIds: z.output<typeof HoldingId>[];
  /** Null while nobody has counted it. */
  numbers: OutputOf<typeof selection> | null;
  /** The selection ends with the move. */
  done: () => void;
};

export const WINDOW = "w-80 max-w-[calc(100vw-2rem)] gap-3 p-3";
export const OPTION =
  "flex w-full items-center gap-3 rounded-md px-1.5 py-2 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-50";

/** Says where the free copies are. The others are where their collection is. */
export function PutAway({ holdingIds, numbers, done }: Moves) {
  const t = useT("cards.put");
  const words = useT("common.action");
  const none = useT("cards")("noPlace");
  const { doors: { onPutAway, onNewPlace } } = useScreen();
  const putAway = useSender(onPutAway);
  const create = useSender(onNewPlace);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [note, setNote] = useState("");
  const { data, error, again } = useLive(list, open ? {} : null);
  const free = numbers?.free ?? 0;

  const [put, putting] = useOnce(async (place: Place | null) => {
    const answer = await putAway({ holdingIds, placeId: place?.placeId ?? null, note: (place && note.trim()) || undefined });
    if (answer.ok) {
      const { copies: n } = answer.data;
      sayWithUndo(place ? t("done", { n, name: place.name }) : t("nowhere", { n }), answer.changeId!);
      setOpen(false);
      done();
    } else sayRefused(answer.error);
    return answer;
  });
  const createAndPut = async (place: { name: string; kind: Place["kind"] }) => {
    const answer = await create(place);
    if (answer.ok) {
      setCreating(false); // the place is there also when nothing goes in it
      await put(answer.data.place);
    }
    return answer;
  };

  const option = (place: Place | null) => {
    const here = numbers?.places.find(({ placeId }) => placeId === (place?.placeId ?? null))?.free ?? 0;
    return (
      <li key={place?.placeId ?? "none"}>
        <button type="button" disabled={!place && here === free} aria-disabled={putting || undefined} onClick={() => void put(place)} className={OPTION}>
          {place ? <PlaceIcon kind={place.kind} /> : <MapPinIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate font-medium">{place?.name ?? none}</span>
          {here > 0 && <span className="shrink-0 text-xs text-muted-foreground">{t("here", { n: here })}</span>}
        </button>
      </li>
    );
  };
  const first = data?.places.length === 0; // without any place there is nothing to choose from
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); setCreating(false); }}>
      <PopoverTrigger disabled={!numbers} render={<Button variant="outline" />}><ArchiveIcon />{t("title")}</PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} className={WINDOW}>
        <PopoverTitle>{t("where", { n: free })}</PopoverTitle>
        {free > 0 && (error && !data ? <Failed code={error.code} again={again} /> : !data ? <Waiting><RowBones rows={3} columns={1} /></Waiting> : creating || first ? (
          <PlaceForm onSend={createAndPut}>
            <Refused />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => (first ? setOpen(false) : setCreating(false))}>{words("cancel")}</Button>
              <SendButton>{t("create")}</SendButton>
            </div>
          </PlaceForm>
        ) : (
          <>
            <FormField id="put-note" label={t("note")}><Input id="put-note" autoComplete="off" maxLength={40} placeholder={t("example")} value={note} onChange={(event) => setNote(event.target.value)} /></FormField>
            <ul className="-mx-1.5 flex max-h-60 flex-col overflow-y-auto [scrollbar-width:thin]">{data.places.map(option)}{option(null)}</ul>
            <Button variant="ghost" size="sm" className="-mx-1.5 justify-start" onClick={() => setCreating(true)}><PlusIcon />{t("newPlace")}</Button>
          </>
        ))}
        {numbers && numbers.copies > free && <p className="border-t pt-2.5 text-xs text-pretty text-muted-foreground">{t("staying", { n: numbers.copies - free })}</p>}
      </PopoverContent>
    </Popover>
  );
}
