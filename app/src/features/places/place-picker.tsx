"use client";
import { CheckIcon, ChevronDownIcon, MapPinIcon, PlusIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { z } from "zod";
import { RowBones } from "@/components/app/bones.tsx";
import { FormField } from "@/components/app/fields.tsx";
import { Refused, SendButton, type Sent } from "@/components/app/form.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { list, type create, type PlaceBrief } from "@/contracts/places.ts";
import { useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { PlaceForm, PlaceIcon } from "./place-form.tsx";

type Place = z.output<typeof PlaceBrief>;
/** As long as `putAway` takes. */
const NOTE_LENGTH = 40;

type PickerProps = {
  /** What is being put away, the heading of the list. */
  what: string;
  /** Where it is now, or where it was just put. */
  place: Place | null;
  onChoose: (place: Place | null) => Promise<Sent>;
  /** The exact spot inside the place. Without `onNote` there is no field for it. */
  note?: string;
  onNote?: (note: string) => Promise<Sent>;
  onNewPlace: Action<typeof create>;
};

/** The button with the place of something, and the list to change it. A choice counts at once, and the list stays open when there is a spot to write. A new place is made in the list too. */
export function PlacePicker({ what, place, onChoose, note = "", onNote, onNewPlace }: PickerProps) {
  const t = useT("places");
  const words = useT("common.action");
  const create = useSender(onNewPlace);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const { data, error, again } = useLive(list, open ? {} : null);
  const first = data?.places.length === 0; // without any place there is nothing to choose from
  const form = creating || first;
  const text = place ? [place.name, note].filter(Boolean).join(", ") : t("none");

  const choose = (next: Place | null) => {
    if (next?.placeId !== place?.placeId) void onChoose(next && { placeId: next.placeId, name: next.name, kind: next.kind });
    if (!onNote || next === null) setOpen(false);
  };
  const createAndChoose = async (made: { name: string; kind: Place["kind"] }) => {
    const answer = await create(made);
    if (answer.ok) {
      title.current?.focus(); // the button that was pressed goes away with the form
      setCreating(false);
      choose(answer.data.place);
    }
    return answer;
  };
  return (
    <Popover
      open={open}
      modal={form} // a click outside would lose the name that was typed
      onOpenChange={(next, { reason }) => {
        if (form && reason === "outside-press") return;
        setOpen(next);
        setCreating(false);
      }}
    >
      <PopoverTrigger render={<Button variant="outline" size="sm" className="max-w-full" />} aria-label={t("current", { what, place: text })}>
        {place ? <PlaceIcon kind={place.kind} className="size-3.5" /> : <MapPinIcon className="text-muted-foreground" />}
        <span className={cn("truncate", !place && "text-muted-foreground")}>{text}</span>
        <ChevronDownIcon className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
        <PopoverTitle ref={title} tabIndex={-1} className="px-1 pt-0.5 outline-none">{form ? t("new") : what}</PopoverTitle>
        {error && !data ? <Failed code={error.code} again={again} /> : !data ? <Waiting><RowBones rows={3} columns={1} className="px-1" /></Waiting> : form ? (
          <div className="px-1 pb-1">
            <PlaceForm onSend={createAndChoose}>
              <Refused />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => (first ? setOpen(false) : setCreating(false))}>{words("cancel")}</Button>
                <SendButton size="sm">{t("form.add")}</SendButton>
              </div>
            </PlaceForm>
          </div>
        ) : (
          <>
            <ul className="max-h-60 overflow-y-auto [scrollbar-width:thin]">
              {data.places.map((one) => (
                <li key={one.placeId}><Option chosen={one.placeId === place?.placeId} onClick={() => choose(one)}><PlaceIcon kind={one.kind} /><span className="truncate">{one.name}</span></Option></li>
              ))}
              <li><Option chosen={!place} onClick={() => choose(null)}><MapPinIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />{t("none")}</Option></li>
            </ul>
            {onNote && place && <Spot key={place.placeId} note={note} onSave={onNote} onEnter={() => setOpen(false)} />}
            <div className="border-t pt-1.5"><Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => setCreating(true)}><PlusIcon />{t("new")}</Button></div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Option({ chosen, onClick, children }: { chosen: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onClick}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        chosen && "font-medium",
      )}
    >
      {children}
      {chosen && <CheckIcon aria-hidden className="ml-auto size-4 shrink-0" />}
    </button>
  );
}

/** The exact spot. It is saved when the person leaves the field, also with the list that closes, and not at every key. */
function Spot({ note, onSave, onEnter }: { note: string; onSave: (note: string) => Promise<Sent>; onEnter: () => void }) {
  const t = useT("places");
  const id = useId();
  const [text, setText] = useState(note);
  const saved = useRef(note);
  const save = async () => {
    const [before, now] = [saved.current, text.trim()];
    if (now === before) return;
    saved.current = now;
    if (!(await onSave(now))?.ok) saved.current = before; // so that leaving the field once more sends it again
  };
  const leave = useRef(save);
  useEffect(() => { leave.current = save; });
  useEffect(() => () => void leave.current(), []);
  return (
    <form className="border-t px-1 pt-2.5" onSubmit={(event) => { event.preventDefault(); void save(); onEnter(); }}>
      <FormField id={id} label={t("spot")}>
        <Input id={id} value={text} onChange={(event) => setText(event.target.value)} onBlur={() => void save()} placeholder={t("spotExample")} maxLength={NOTE_LENGTH} autoComplete="off" />
      </FormField>
    </form>
  );
}
