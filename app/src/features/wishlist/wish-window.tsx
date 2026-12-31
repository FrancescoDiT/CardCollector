"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Window } from "@/components/app/window.tsx";
import { CardSearch } from "@/components/cards/card-search.tsx";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { one } from "@/contracts/wishes.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useSender } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import type { WishDoors } from "./doors.ts";
import { changesTo, draftOf, type detailsFrom, type Draft } from "./draft.ts";
import { WishForm, type Card } from "./wish-form.tsx";
import type { Wish } from "./wish-name.ts";

type Opens = { open: boolean; onOpenChange: (open: boolean) => void };
type Details = ReturnType<typeof detailsFrom>;

/** Adds wishes, one after the other. */
export function NewWishWindow({ open, onOpenChange, onAdd }: Opens & Pick<WishDoors, "onAdd">) {
  const t = useT("wishlist.wish");
  return <Window open={open} onOpenChange={onOpenChange} title={t("new")} className="sm:max-w-xl"><NewWish onAdd={onAdd} /></Window>;
}

/** Changes one. `wish` is what the page has of it. From a message there is only its number, and the window asks for the rest. */
export function EditWishWindow({ open, onOpenChange, wishId, wish, onChange }: Opens & { wishId: string; wish?: Wish } & Pick<WishDoors, "onChange">) {
  const t = useT("wishlist.form");
  return (
    <Window open={open} onOpenChange={onOpenChange} title={t("edit")} className="sm:max-w-xl">
      {wish ? <EditWish wish={wish} onChange={onChange} onDone={() => onOpenChange(false)} /> : <AskedWish wishId={wishId} onChange={onChange} onDone={() => onOpenChange(false)} />}
    </Window>
  );
}

function NewWish({ onAdd }: Pick<WishDoors, "onAdd">) {
  const t = useT("wishlist.wish");
  const words = useT("wishlist.form");
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const send = useSender(onAdd);
  const empty = () => ({ card: null, draft: draftOf(null, currency, language) });
  const [{ card, draft }, setNow] = useState<{ card: Card | null; draft: Draft }>(empty);
  const [added, setAdded] = useState(false);
  const save = async (details: Details) => {
    const answer = await send({ printingId: card!.printingId, copies: draft.copies, ...details });
    if (answer.ok) {
      sayWithUndo(t("added", { n: draft.copies, name: card!.name.text }), answer.changeId!);
      setNow(empty());
      setAdded(true);
    }
    return answer;
  };
  return (
    <CardThenForm
      card={card}
      draft={draft}
      isNew
      status={added && card === null ? words("done") : ""}
      onCard={(next) => setNow({ card: next, draft })}
      onDraft={(some) => setNow((now) => ({ ...now, draft: { ...now.draft, ...some } }))}
      onSend={save}
    />
  );
}

function AskedWish({ wishId, onChange, onDone }: { wishId: string; onDone: () => void } & Pick<WishDoors, "onChange">) {
  const { data, error, again } = useLive(one, { wishId });
  if (data) return <EditWish wish={data.wish} onChange={onChange} onDone={onDone} />;
  return error ? <Failed code={error.code} again={again} /> : <Waiting><FormBones /></Waiting>;
}

function EditWish({ wish, onChange, onDone }: { wish: Wish; onDone: () => void } & Pick<WishDoors, "onChange">) {
  const t = useT("wishlist.form");
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const send = useSender(onChange);
  const [opened] = useState(wish); // what is different is told from the wish that the person has seen
  const [card, setCard] = useState<Card>(wish.printing);
  const [draft, setDraft] = useState(() => draftOf(wish, currency, language));
  const save = async (details: Details) => {
    const changes = changesTo(opened, card.printingId, details);
    const answer = Object.keys(changes).length > 0 ? await send({ wishId: opened.wishId, ...changes }) : { ok: true as const };
    if (answer.ok) {
      toast(t("saved", { name: card.name.text }));
      onDone();
    }
    return answer;
  };
  return <CardThenForm card={card} draft={draft} isNew={false} onCard={setCard} onDraft={(some) => setDraft((now) => ({ ...now, ...some }))} onSend={save} />;
}

/** The search as long as there is no card, or while another one is being chosen. Then the form. */
function CardThenForm({ card, draft, isNew, status, onCard, onDraft, onSend }: {
  card: Card | null;
  draft: Draft;
  isNew: boolean;
  status?: string;
  onCard: (card: Card) => void;
  onDraft: (some: Partial<Draft>) => void;
  onSend: Parameters<typeof WishForm>[0]["onSend"];
}) {
  const t = useT("wishlist.form");
  const found = useT("wishlist.found");
  const close = useT("common.action")("close");
  const [picking, setPicking] = useState<"no" | "again" | "done">("no");
  const searching = card === null || picking === "again";
  return (
    <>
      <DialogDescription className="-mt-3 pr-8">{t(searching ? "pick" : "text")}</DialogDescription>
      <p role="status" className="text-sm font-medium text-positive empty:hidden">{status}</p>
      {searching ? (
        <>
          <CardSearch
            inWindow
            note={({ wishes }) => (wishes > 0 ? found("wished", { n: wishes }) : null)}
            onChoose={(next) => { onCard(next); setPicking(card ? "done" : "no"); }}
            className="max-h-[min(24rem,45vh)]"
          />
          <DialogFooter>{card ? <Button variant="outline" onClick={() => setPicking("done")}>{t("keep")}</Button> : <DialogClose render={<Button variant="outline" />}>{close}</DialogClose>}</DialogFooter>
        </>
      ) : (
        <WishForm key={card.printingId} card={card} draft={draft} isNew={isNew} focusOnCard={picking === "done"} onDraft={onDraft} onChangeCard={() => setPicking("again")} onSend={onSend} />
      )}
    </>
  );
}

const FormBones = () => (
  <div aria-hidden className="flex flex-col gap-5">
    <div className="flex gap-3"><CardBone className="w-14" /><div className="flex flex-1 flex-col gap-2 py-1"><Bone className="h-4 w-1/2" /><Bone className="h-3 w-1/3" /><Bone className="h-4 w-1/4" /></div></div>
    <div className="grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((field) => <div key={field} className="flex flex-col gap-1.5"><Bone className="h-3 w-20" /><Bone className="h-8" /></div>)}</div>
  </div>
);
