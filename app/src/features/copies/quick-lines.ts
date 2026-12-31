// The lines of the quick entry after Enter. Each one looks for its card and is saved by itself, so who types ten codes never waits. A line that is saved goes
// away. The others stay here, also when the page is closed and opened again, as long as the app is open.
import { useSyncExternalStore } from "react";
import type { z } from "zod";
import { byCode } from "@/contracts/catalogue.ts";
import type { add } from "@/contracts/copies.ts";
import type { InputOf } from "@/contracts/core.ts";
import type { CardLanguage } from "@/contracts/values.ts";
import { read, sender, type Action } from "@/lib/calls.ts";
import type { Scope } from "@/lib/game.ts";
import type { QuickLine } from "@/lib/quick-entry.ts";
import { askToSignIn } from "@/lib/session-ended.ts";
import { judge, languageOfCode, type Card, type Cards, type Verdict } from "./judge-line.ts";
import { tellAdded } from "./tell-added.ts";

/** A line as it was at Enter: what is chosen or typed after that is for the next one. */
export type TakenLine = Pick<InputOf<typeof add>, "kind" | "condition" | "price"> & {
  text: string;
  read: QuickLine;
  game: Scope;
  /** The one of the line, otherwise the one of the page. Null for today. */
  day: string | null;
  /** For a line that says none. */
  defaultLang: z.output<typeof CardLanguage>;
};
type State =
  | { step: "looking" | "saving" }
  | { step: "stopped"; verdict: Exclude<Verdict, { kind: "add" }>; choose: (card: Card) => void }
  /** `unsure` when nobody knows whether it was saved. The same number goes with the next press. */
  | { step: "failed"; error: { code: string }; again: () => void };
export type WaitingLine = TakenLine & { id: number; state: State };

let lines: readonly WaitingLine[] = [];
let count = 0;
const listeners = new Set<() => void>();
const listen = (tell: () => void) => { listeners.add(tell); return () => void listeners.delete(tell); };
const set = (next: readonly WaitingLine[]) => {
  lines = next;
  for (const tell of listeners) tell();
};
const NONE: readonly WaitingLine[] = [];
export const useWaitingLines = () => useSyncExternalStore(listen, () => lines, () => NONE);
export const leaveOut = (id: number) => set(lines.filter((line) => line.id !== id));

/** `known` are the cards of its code, when the page has them already, and `chosen` the one that was pressed before Enter. */
export function takeLine(line: TakenLine, onAdd: Action<typeof add>, known: Cards | null, chosen?: Card) {
  const id = ++count;
  const send = sender(onAdd);
  const show = (state: State) => set(lines.map((one) => (one.id === id ? { ...one, state } : one)));

  const look = async () => {
    show({ step: "looking" });
    const answer = (await read(byCode, line.read.code!))!; // without a signal nobody cancels it
    if (answer.ok) return decide(answer.data);
    if (answer.error.code === "signedOut") askToSignIn();
    show({ step: "failed", error: answer.error, again: look });
  };
  const decide = (cards: Cards, card?: Card) => {
    const verdict = judge(line.read, cards, line.game, card);
    if (verdict.kind === "add") return void save(verdict);
    show({ step: "stopped", verdict, choose: (one) => decide(cards, one) });
  };
  const save = async (verdict: Extract<Verdict, { kind: "add" }>) => {
    show({ step: "saving" });
    const { card, version } = verdict;
    const { kind, condition, price, day, defaultLang } = line;
    const quantity = line.read.quantity ?? 1;
    const lang = line.read.lang ?? languageOfCode(line.read, card) ?? defaultLang;
    const answer = await send({ variantId: version.variantId, lang, condition, quantity, kind, price, day });
    if (!answer.ok) return show({ step: "failed", error: answer.error, again: () => void save(verdict) });
    leaveOut(id);
    tellAdded(answer.changeId!, { n: quantity, name: card.name.text, day });
  };

  set([...lines, { ...line, id, state: { step: "looking" } }]);
  if (line.read.code === null) decide({ knownSet: false, cards: [] });
  else if (known) decide(known, chosen);
  else void look();
}
