"use client";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import type { z } from "zod";
import { sayRefused } from "@/components/app/messages.ts";
import type { PlaceBrief } from "@/contracts/places.ts";
import { PlacePicker } from "@/features/places/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { readAfter, useBlock } from "@/lib/block.tsx";
import { UNSURE, useSender } from "@/lib/calls.ts";
import { reread } from "@/lib/reread.ts";
import type { Doors } from "./doors.ts";
import { Labelled, type Holding } from "./row-parts.tsx";

type Place = z.output<typeof PlaceBrief>;

/** The free copies of one kind are all in one place, with a note for the exact spot. */
export function FreePlace({ holding: { holdingId, place }, doors: { onPutAway, onNewPlace } }: { holding: Holding; doors: Doors }) {
  const t = useT("cardPage.where");
  const { now, putAway } = usePutAway(holdingId, place, onPutAway);
  return (
    <Labelled label={t("free")}>
      <PlacePicker
        what={t("free")}
        place={now}
        note={now?.note ?? ""}
        onChoose={(next) => putAway(next, null)} // the old spot says nothing about the new place
        onNote={(note) => putAway(now, note || null)}
        onNewPlace={onNewPlace}
      />
    </Labelled>
  );
}

/** A choice is seen at once. It does not hold the next one back: the note can be left while the place is still on its way, and it would be lost. The last one counts. */
function usePutAway(holdingId: string, place: Holding["place"], onPutAway: Doors["onPutAway"]) {
  const block = useBlock();
  const router = useRouter();
  const send = useSender(onPutAway);
  const [ahead, setAhead] = useState<{ place: Holding["place"]; open: number; seen: unknown } | null>(null);
  const asked = useRef(block.asked);
  useLayoutEffect(() => { asked.current = block.asked; });
  if (ahead?.open === 0 && readAfter(block, ahead.seen)) setAhead(null);
  const putAway = async (next: Place | null, note: string | null) => {
    setAhead((was) => ({ place: next && { ...next, note }, open: (was?.open ?? 0) + 1, seen: null }));
    const answer = await send({ holdingIds: [holdingId], placeId: next?.placeId ?? null, note });
    const seen = asked.current;
    const unsure = !answer.ok && UNSURE.includes(answer.error.code);
    setAhead((was) => (was && (was.open > 1 || answer.ok || unsure) ? { ...was, open: was.open - 1, seen } : null));
    if (!answer.ok) sayRefused(answer.error);
    if (unsure) void reread(router);
    return answer;
  };
  return { now: ahead ? ahead.place : place, putAway };
}
