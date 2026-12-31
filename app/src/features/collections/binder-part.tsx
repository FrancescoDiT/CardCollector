"use client";
// The pages of the binder: what they show, and the cards that move, leave and come in.
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Binder, type BinderHandle } from "@/components/binder/binder.tsx";
import { BinderBones } from "@/components/binder/cover.tsx";
import { pocketAt, POCKETS, pocketsOf, versionOf, type CardPocket, type MissingPocket, type Pocket } from "@/components/binder/pockets.ts";
import { binder } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { Around as Block, useBlock } from "@/lib/block.tsx";
import { read, useSender } from "@/lib/calls.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { ArrangeNote } from "./arrange-note.tsx";
import { useFillPlace, useTakeOut } from "./inside.tsx";
import { landOn } from "./land-on.ts";
import { useMoves } from "./moves.ts";
import { NothingFound } from "./nothing.tsx";
import { PocketWindow } from "./pocket-window.tsx";
import { useScreen, type One } from "./screen.ts";
import { binderInput, questionOf } from "./view.ts";

type Answer = OutputOf<typeof binder>;
const placeAt = (index: number) => ({ page: Math.floor(index / POCKETS) + 1, pocket: (index % POCKETS) + 1 });
const nameIn = (pocket: Pocket | null | undefined) => (pocket?.kind === "card" ? pocket.printing.name.text : "");

export function BinderPart({ collection, drawn }: { collection: One; drawn?: Drawn<typeof binder> }) {
  const t = useT("collections.arrange");
  const { integer } = useFormat();
  const { collectionId, asked, view, change, doors, setAdding, showRef, decided } = useScreen();
  const block = useBlock();
  const words = JSON.stringify(questionOf(collectionId, asked));
  const [shown, setShown] = useState<{ words: string; decided: number; data: Answer } | null>(null);
  const other = shown !== null && shown.words !== words;
  // Only with one game chosen some pockets can be grey.
  const grey = asked.game !== null && shown !== null && !other && shown.decided === decided ? shown.data.grey : null;
  const live = useLive(binder, binderInput(collectionId, asked, grey), drawn);
  const { data, error, asked: reading, again } = live;
  // After a change the server draws the block again, and until then it is the old one.
  const old = live.old || block.old;
  if (data && !live.old && !error && (shown?.data !== data || other || shown.decided !== decided)) setShown({ words, decided, data });

  // The address can ask for a page that the binder does not have any more.
  const last = shown?.data.pages ?? view.page;
  const past = shown !== null && !other && view.page > last;
  useEffect(() => { if (past) change({ page: last }); }, [past, last, change]);

  const mixed = collection.takes.kind === "customSet";
  const answered = useMemo(() => (shown ? pocketsOf(shown.data, (pocket): Pocket | null => (pocket.kind === "empty" ? null : pocket.kind === "missing" ? { ...pocket, mixed } : pocket)) : []), [shown, mixed]);
  const { pockets, move, hold } = useMoves(answered, { asked: reading, old, error, again }, versionOf);
  const sendMove = useSender(doors.onMoveCard);
  const message = useRef<string | null>(null);
  const onMove = async (from: number, to: number) => {
    const [card, there] = [pocketAt(pockets, from), pocketAt(pockets, to)];
    const answer = await move(from, to, (card, other) => sendMove({ collectionId, card, from: placeAt(from), to: placeAt(to), other }));
    if (!answer) return;
    if (!answer.ok) return sayRefused(answer.error);
    const { page, pocket } = placeAt(to);
    message.current = sayWithUndo(there ? t("swapped", { a: nameIn(card), b: nameIn(there) }) : t("moved", { name: nameIn(card), page: integer(page), pocket: integer(pocket) }), answer.changeId!);
  };
  /** The message of a move is over the pages, so it goes away with the next card in hand. */
  const onHold = (index: number | null) => {
    hold(index);
    if (index !== null && message.current) toast.dismiss(message.current);
  };

  const handle = useRef<BinderHandle>(null);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    showRef.current = async (find) => {
      const answer = await read(binder, { ...questionOf(collectionId, asked), find, from: 1, pages: 1 });
      if (!answer?.ok || !answer.data.found) return;
      const { page, pocket } = answer.data.found;
      const index = (page - 1) * POCKETS + pocket - 1;
      flushSync(() => handle.current?.open(index));
      landOn(area.current, `[data-page]:not([inert]) [data-pocket="${index}"]`);
    };
    return () => { showRef.current = null; };
  });

  const takeOut = useTakeOut();
  const fill = useFillPlace();
  /** The pocket whose copies are being chosen, and the button that asked. Both stay while the window goes away. */
  const [chosen, setChosen] = useState<{ pocket: CardPocket; button: HTMLElement } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const onTakeOut = async (pocket: CardPocket, button: HTMLElement) => {
    if (pocket.copies === 1 && pocket.holdingId) return takeOut(pocket.printing.name.text, [pocket.holdingId]);
    setChosen({ pocket, button });
    setChoosing(true);
  };

  if (!shown) return error ? <Failed code={error.code} again={again} /> : <Waiting><BinderBones /></Waiting>;
  const { movable, total } = shown.data;
  const missing = collection.goal !== null && view.missing;
  const searches = asked.search !== "";
  return (
    // Dimmed only while other cards are on their way, not when the same pages are read again.
    <div ref={area} data-old={(other && !error) || undefined} className="later">
      {error && <Failed code={error.code} again={again} />}
      {total === 0 && searches ? <NothingFound /> : (
        <Block value={{ asked: reading, old, error }}>
          <Binder
            ref={handle}
            hue={collection.hue}
            pages={last}
            pockets={pockets}
            page={view.page}
            onPage={(page) => change({ page })}
            onMove={movable && !other ? (from, to) => void onMove(from, to) : undefined}
            onHold={onHold}
            onAdd={searches || missing ? undefined : () => setAdding(true)}
            onFill={async ({ free, printing }: MissingPocket) => (free ? fill(printing.name.text, free) : undefined)}
            onTakeOut={onTakeOut}
            note={(turns) => <ArrangeNote collection={collection} answer={shown.data} turns={turns} />}
          />
          {chosen && <PocketWindow {...chosen} open={choosing} onClose={() => setChoosing(false)} />}
        </Block>
      )}
    </div>
  );
}
