"use client";
// What the browser reads by itself and leaves on the screen. The answer of a Server Action draws again only what the server had drawn. Without
// this file a list that the browser has read would go on showing what was there before the change.
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import type { InputOf, OutputOf, Reading } from "@/contracts/core.ts";
import { useBack } from "./back.ts";
import { setBuild } from "./build.ts";
import { read, setDrawnFor, type Answer } from "./calls.ts";
import { atTheDoor, useOnePerson } from "./person.ts";

const Drawing = createContext("");

/**
 * Around every page, in the root layout: `<Fresh {...(await drawing())}>{children}</Fresh>`. The number `drawing` is another one each time that the
 * server draws the page again: after a writing, an undo, the refusal of an old page. The login and the registration belong to nobody, so what they send
 * says no person, also when they were opened from a page of somebody.
 */
export function Fresh({ drawing, build, drawnFor, children }: { drawing: string; build: string; drawnFor: string | null; children: ReactNode }) {
  const who = atTheDoor(usePathname()) ? null : drawnFor;
  useBack();
  useOnePerson(drawnFor);
  useLayoutEffect(() => setDrawnFor(who), [who]);
  useLayoutEffect(() => setBuild(build), [build]);
  return <Drawing value={drawing}>{children}</Drawing>;
}

/** An answer that the server has already put in the page, with its question. */
export type Drawn<Op extends Reading> = { input: InputOf<Op>; data: OutputOf<Op> };

/**
 * A live reading that stays on the screen: `const { data, error, old, again } = useLive(copies.justAdded, { since })`. It asks when the input
 * changes, and each time the server has drawn the page again. With null in place of the input it asks nothing and has nothing to show.
 * With `drawn`, what the server has already answered, it asks nothing until the input changes. When the person comes back to that input it asks.
 * - `data`: the last good answer, null before the first one. It stays while a newer one is on its way, and when that one fails.
 * - `old`: the answer to this input is not here yet, so the block is dimmed. During a pause in typing the question has not changed yet, so `old` is
 *   false: a screen with a pause also compares the input it has asked with what is in the field.
 * - `error`: why the last question had no good answer, or null. `again` asks once more, for the button "try again".
 * - `asked`: another one each time that it asks, for the controls of the block (block.tsx).
 * A list in pages has one component for each page, each with its own reading. What belongs to another thing, for example to another card, gets a `key`.
 */
export function useLive<Op extends Reading>(contract: Op, input: InputOf<Op> | null, drawn?: Drawn<Op>) {
  const drawing = useContext(Drawing);
  const [tries, setTries] = useState(0);
  const [last, setLast] = useState<{ question: string; answer: Answer<Op> | null; data: OutputOf<Op> | null }>({ question: "", answer: null, data: null });
  const written = input === null ? null : JSON.stringify(input);
  const question = `${drawing} ${tries} ${written}`;
  const [left, setLeft] = useState<OutputOf<Op> | null>(null);
  const same = drawn !== undefined && JSON.stringify(drawn.input) === written;
  if (drawn && !same && left !== drawn.data) setLeft(drawn.data); // from now on a change with `redraws: false` can have made it old
  const ready = same && left !== drawn.data;
  if (ready && last.data !== drawn.data) setLast({ question, answer: null, data: drawn.data });
  const asks = written !== null && !ready;
  useEffect(() => {
    if (!asks) return;
    const stop = new AbortController();
    void read(contract, JSON.parse(written) as InputOf<Op>, stop.signal).then((answer) => {
      if (answer) setLast((before) => ({ question, answer, data: answer.ok ? answer.data : before.data }));
    });
    return () => stop.abort();
  }, [contract, asks, written, question]);
  const { answer, data } = last;
  return {
    data: written === null ? null : data,
    error: !asks || !answer || answer.ok ? null : answer.error,
    old: asks && last.question !== question,
    asked: question,
    again: () => {
      if (drawn) setLeft(drawn.data);
      setTries((n) => n + 1);
    },
  };
}
