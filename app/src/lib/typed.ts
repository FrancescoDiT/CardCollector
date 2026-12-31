"use client";
import { useEffect, useRef, useState } from "react";
import type { InputOf, OutputOf, Reading } from "@/contracts/core.ts";
import { read, type Answer } from "./calls.ts";
import { useLive } from "./live.tsx";

/**
 * A field whose words are asked while they are typed: `const field = useTyped(catalogue.search, inputOf, act)`.
 * `inputOf` makes the question from the words, or null when there is nothing to ask. `live` is what to show, asked after a pause.
 * Enter acts on what is in the field: `field.enter()` calls `act` with the answer to these words. When it is not there yet it is asked at once, and `act`
 * is called one time when it arrives. Another letter, `stop()` for Escape, and the end of the screen cancel it. While it waits, `waiting` is true.
 */
export function useTyped<Op extends Reading>(contract: Op, inputOf: (text: string) => InputOf<Op> | null, act: (answer: Answer<Op>, text: string) => void, pause = 250) {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [waiting, setWaiting] = useState(false);
  const way = useRef<AbortController>(null);
  const stop = () => {
    way.current?.abort();
    way.current = null;
    setWaiting(false);
  };
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text), pause);
    return () => clearTimeout(timer);
  }, [text, pause]);
  useEffect(() => () => way.current?.abort(), []);
  const input = inputOf(text);
  const question = inputOf(asked);
  const live = useLive(contract, question);
  const right = JSON.stringify(input) === JSON.stringify(question) && !live.old && live.error === null && live.data !== null;
  const enter = async () => {
    if (input === null || way.current) return;
    if (right) return act({ ok: true, data: live.data as OutputOf<Op> } as Answer<Op>, text);
    way.current = new AbortController();
    setWaiting(true);
    const answer = await read(contract, input, way.current.signal);
    if (!answer) return; // cancelled
    way.current = null;
    setWaiting(false);
    act(answer, text);
  };
  return { text, type: (next: string) => { stop(); setText(next); }, enter, stop, waiting, live, right };
}
