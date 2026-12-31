"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Binder } from "@/components/binder/binder.tsx";
import { BinderBones } from "@/components/binder/cover.tsx";
import { pocketsOf, startFor } from "@/components/binder/pockets.ts";
import { binder } from "@/contracts/cards.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { NoCards } from "./no-cards.tsx";
import { useScreen, type BinderAnswer } from "./screen.ts";

/** The same cards in a binder, one pocket for each version. */
export function BinderView({ drawn }: { drawn?: Drawn<typeof binder> }) {
  const { list, question, change, tell } = useScreen();
  const { data, old, error, again } = useLive(binder, { ...question, from: startFor(list.page), pages: 8 }, drawn);
  const words = JSON.stringify(question);
  const [shown, setShown] = useState<{ words: string; data: BinderAnswer } | null>(null);
  if (data && !old && !error && (shown?.data !== data || shown.words !== words)) setShown({ words, data });
  const now = useRef(question);
  useEffect(() => { now.current = question; });
  useEffect(() => { if (shown) tell(shown.data, now.current); }, [shown, tell]);
  // The address can ask for a page that the binder does not have any more.
  const last = shown?.data.pages ?? list.page;
  const past = shown?.words === words && list.page > last;
  useEffect(() => { if (past) change({ page: last }); }, [past, last, change]);
  const pockets = useMemo(() => (shown ? pocketsOf(shown.data, (pocket) => ({ ...pocket, kind: "card" as const })) : []), [shown]);
  const area = useRef<HTMLDivElement>(null);
  return (
    // Dimmed only while other cards are on their way. The pages that are not here yet have a placeholder of their own.
    <div ref={area} tabIndex={-1} data-old={(shown && shown.words !== words && !error) || undefined} className="later outline-none">
      {error && <Failed code={error.code} again={again} />}
      {!shown ? !error && <Waiting><BinderBones /></Waiting>
        : shown.data.empty ? <NoCards answer={shown.data} done={() => area.current?.focus()} />
        : <Binder pages={last} pockets={pockets} page={list.page} onPage={(page) => change({ page })} />}
    </div>
  );
}
