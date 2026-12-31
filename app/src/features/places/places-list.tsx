"use client";
import { MapPinIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Bone } from "@/components/app/bones.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Question, Window, WindowFoot } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { OutputOf } from "@/contracts/core.ts";
import type { create, list, remove, update } from "@/contracts/places.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { PlaceForm, PlaceIcon } from "./place-form.tsx";

type Places = OutputOf<typeof list>;
type Place = Places["places"][number];
export type PlaceDoors = { onCreate: Action<typeof create>; onUpdate: Action<typeof update>; onRemove: Action<typeof remove> };

/** The places of the house, with what is inside, for the settings. */
export function PlacesList({ places, withoutPlace, onUpdate, onRemove }: Places & Omit<PlaceDoors, "onCreate">) {
  const t = useT("places");
  const words = useT("common");
  const { list: names } = useFormat();
  const area = useKeptFocus<HTMLDivElement>();
  const remove = useSender(onRemove);
  // The place stays while its window closes.
  const [editing, setEditing] = useState<{ place: Place; open: boolean } | null>(null);
  const [asked, setAsked] = useState<{ place: Place; open: boolean } | null>(null);
  const removeAsked = async () => {
    const { placeId, name } = asked!.place;
    const answer = await remove({ placeId });
    if (answer.ok) sayWithUndo(t("delete.done", { name }), answer.changeId!);
    return answer;
  };
  const inside = ({ collections }: Place) => ({ n: collections.length, names: names(collections.map(({ name }) => name)) });
  const copies = (n: number) => <span className="shrink-0 text-sm tabular-nums">{words("copies", { n })}</span>;
  return (
    <div ref={area} tabIndex={-1} role="region" aria-label={t("title")} className="outline-none">
      {places.length === 0 && <Empty className="p-4"><EmptyHeader><EmptyTitle>{t("empty.title")}</EmptyTitle><EmptyDescription>{t("empty.text")}</EmptyDescription></EmptyHeader></Empty>}
      <ul className="divide-y">
        {places.map((place) => (
          <li key={place.placeId} className="flex items-center gap-3 py-2.5">
            <PlaceIcon kind={place.kind} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{place.name}</p>
              <p className="line-clamp-2 text-xs text-muted-foreground">{t(`kind.${place.kind}`)}{place.collections.length > 0 && ` · ${t("inside", inside(place))}`}</p>
            </div>
            {copies(place.copies)}
            <span className="flex shrink-0">
              <Button variant="ghost" size="icon-sm" aria-label={t("editOf", { name: place.name })} title={words("action.edit")} onClick={() => setEditing({ place, open: true })}><PencilIcon /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={t("deleteOf", { name: place.name })} title={words("action.delete")} onClick={() => setAsked({ place, open: true })}><Trash2Icon /></Button>
            </span>
          </li>
        ))}
        {withoutPlace > 0 && (
          <li className="flex items-center gap-3 py-2.5 text-sm text-muted-foreground">
            <MapPinIcon aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">{t("withoutPlace")}</span>
            {/* In line with the numbers above, which have two buttons after them. */}
            <span className="shrink-0 pr-17">{copies(withoutPlace)}</span>
          </li>
        )}
      </ul>
      {editing && <PlaceWindow open={editing.open} onClose={() => setEditing({ ...editing, open: false })} place={editing.place} onUpdate={onUpdate} />}
      {asked && (
        <Question
          open={asked.open}
          onOpenChange={(open) => setAsked({ ...asked, open })}
          title={t("delete.title", { name: asked.place.name })}
          text={<>{t("delete.text", { n: asked.place.copies })}{asked.place.collections.length > 0 && ` ${t("delete.collections", inside(asked.place))}`}</>}
          yes={t("delete.yes")}
          onYes={removeAsked}
          destructive
        />
      )}
    </div>
  );
}

function PlaceWindow({ open, onClose, place: { placeId, ...place }, onUpdate }: { open: boolean; onClose: () => void; place: Place; onUpdate: PlaceDoors["onUpdate"] }) {
  const t = useT("places");
  const save = useT("common.action")("save");
  const send = useSender(onUpdate);
  return (
    <Window open={open} onOpenChange={onClose} title={t("form.edit")} className="sm:max-w-md">
      <PlaceForm
        autoFocus={false}
        place={place}
        onSend={async ({ name, kind }) => {
          const answer = await send({ placeId, name, kind });
          if (!answer.ok) return answer;
          if (answer.changeId) sayWithUndo(t("changed", { name }), answer.changeId);
          onClose();
          return answer;
        }}
      >
        <WindowFoot send={save} />
      </PlaceForm>
    </Window>
  );
}

/** The button over the list, with its window. */
export function NewPlaceButton({ onCreate }: Pick<PlaceDoors, "onCreate">) {
  const t = useT("places");
  const send = useSender(onCreate);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><PlusIcon />{t("new")}</Button>
      <Window open={open} onOpenChange={setOpen} title={t("new")} className="sm:max-w-md">
        <PlaceForm
          autoFocus={false}
          onSend={async (place) => {
            const answer = await send(place);
            if (!answer.ok) return answer;
            sayWithUndo(t("added", { name: place.name }), answer.changeId!);
            setOpen(false);
            return answer;
          }}
        >
          <WindowFoot send={t("form.add")} />
        </PlaceForm>
      </Window>
    </>
  );
}

export function PlacesBones() {
  return (
    <div aria-hidden className="divide-y">
      {["w-36", "w-28", "w-20"].map((width) => (
        <div key={width} className="flex h-14.25 items-center gap-3 py-2.5">
          <Bone className="size-4" />
          <span className="flex-1"><Bone className={`h-3.5 ${width}`} /><Bone className="mt-2 h-3 w-2/5" /></span>
          <Bone className="h-3.5 w-14" />
          <Bone className="h-7 w-14" />
        </div>
      ))}
      <div className="flex h-10 items-center gap-3"><Bone className="size-4" /><span className="flex-1"><Bone className="h-3.5 w-32" /></span><Bone className="mr-17 h-3.5 w-14" /></div>
    </div>
  );
}
