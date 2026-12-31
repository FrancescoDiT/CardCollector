// What this window knows of the draft. The changes go to the server one at a time: two together would refuse each other, and `turn` could not say any more
// whether another window has changed something. The page is always the one that the server has drawn, with only the chosen cards on top of it.
import type { z } from "zod";
import type { InputOf } from "@/contracts/core.ts";
import {
  MAX_FILE_BYTES, text as draftText, upload, type chooseCard, type confirm, type ImportCounts, type ImportDraft, type ImportRow, type setColumns as columnsContract,
} from "@/contracts/imports.ts";
import type { sentenceOf } from "@/i18n/errors.ts";
import { addressOf, forWhom, sender, sendFile, UNSURE, type Action } from "@/lib/calls.ts";

export type Draft = z.output<typeof ImportDraft>;
export type Row = z.output<typeof ImportRow>;
type Counts = z.output<typeof ImportCounts>;
/** How the file is read. */
export type Columns = Omit<InputOf<typeof columnsContract>, "draftId">;
type Refused = Parameters<typeof sentenceOf>[0];
type At = Pick<Draft, "draftId" | "turn">;

export type Seen = {
  /** The last draft that the server has drawn. Undefined before the first page. */
  draft: Draft | null | undefined;
  /** What is in the box. Null while its text is on the way. */
  text: string | null;
  /** The name of a file that is on its way. */
  opening: string | null;
  /** Why the text or the file was not read. Without an error there is no text in the box. `again` is there when another try can help. */
  problem: { error: Refused | null; again: (() => unknown) | null } | null;
  /** The columns as they were just chosen, until the page has them. */
  wish: Columns | null;
  /** Of the last card that was chosen, until the page has them. */
  counts: Counts | null;
  /** The rows whose card was chosen after the page was drawn, by line. */
  rows: ReadonlyMap<number, Row>;
  /** The page shows the draft of now, which is the one of the text in the box and of the columns above. */
  fresh: boolean;
  /** And nothing waits for its answer, so the yes brings in what the person sees. */
  settled: boolean;
};
type Actions = { onColumns: Action<typeof columnsContract>; onChoose: Action<typeof chooseCard>; onConfirm: Action<typeof confirm> };

/** How long the typing has to stop before the text goes. */
const STILL = 700;
const NO_ROWS: ReadonlyMap<number, Row> = new Map();
const CAN_GO_AGAIN = [...UNSURE, "signedOut", "oldPage"];

const atOf = ({ draftId, turn }: At): At => ({ draftId, turn });
const same = (a: At | null | undefined, b: At | null) => a?.draftId === b?.draftId && a?.turn === b?.turn;
/** A new draft always has a larger number than the ones before. */
const isOlder = (a: At, b: At) => (a.draftId === b.draftId ? a.turn < b.turn : BigInt(a.draftId) < BigInt(b.draftId));
const isStale = ({ code }: Refused) => code === "notFound" || code === "changedMeanwhile";
const titlesOf = ({ columns }: Draft) => JSON.stringify(columns.map(({ title }) => title));
const csv = (content: BlobPart) => new Blob([content], { type: "text/csv" });
const tooLarge = ({ size }: Blob): Refused | null => (size > MAX_FILE_BYTES ? { code: "fileTooLarge", details: { maxBytes: MAX_FILE_BYTES } } : null);

/** `ask` asks the server for the page again. `refuse` says why the columns stay as they were. */
export function keepDraft({ onColumns, onChoose, onConfirm }: Actions, ask: () => unknown, refuse: (error: Refused) => void) {
  const [sendColumns, sendChoice, sendYes] = [sender(onColumns), sender(onChoose), sender(onConfirm)];
  let seen: Seen = { draft: undefined, text: null, opening: null, problem: null, wish: null, counts: null, rows: NO_ROWS, fresh: false, settled: false };
  /** What the page shows, with the chosen cards. Null while nobody knows whether it is still right. */
  let page: At | null = null;
  /** The newest one that an answer or a page has named. */
  let now: At | null = null;
  /** The text of the draft, and of which turn it is. */
  let saved: { text: string; at: At } | null = null;
  /** The turn whose text did not arrive. It is asked again with the next page, or with the button. */
  let unread: At | null = null;
  /** The columns that the server has taken, and in which turn. */
  let taken: { wish: Columns; at: At } | null = null;
  /** False while a day is being written. */
  let columnsReady = true;
  /** What goes again by itself with the next page. */
  let resend: (() => unknown) | null = null;
  let typing: ReturnType<typeof setTimeout> | undefined;
  let line: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  let choices = 0;
  const listeners = new Set<() => void>();

  /** An answer never writes in a box whose text was not sent yet. */
  const unsent = () => seen.text !== null && seen.text !== (saved?.text ?? "");
  const isFresh = () => page !== null && same(page, now) && same(saved?.at, now) && !unsent() && seen.wish === null;
  const say = (some: Partial<Seen> = {}) => {
    seen = { ...seen, ...some };
    if (taken && page && !isOlder(page, taken.at)) {
      if (seen.wish === taken.wish) seen.wish = null;
      taken = null;
    }
    seen.fresh = isFresh() && waiting === choices;
    seen.settled = seen.fresh && waiting === 0;
    for (const tell of listeners) tell();
  };
  const inLine = <Value>(work: () => Promise<Value>, isChoice = false): Promise<Value> => {
    const count = (by: number) => {
      waiting += by;
      if (isChoice) choices += by;
      say();
    };
    count(1);
    const done = line.then(work).finally(() => {
      count(-1);
      readWhenNeeded();
    });
    line = done.catch(() => {});
    return done;
  };

  /** The change has made the next turn. When the answer has another one, a second window has changed something in between: the text too, perhaps. */
  const moved = (before: At, after: At) => {
    const next = after.turn === before.turn + 1;
    if (next && saved && same(saved.at, before)) saved = { ...saved, at: atOf(after) };
    if (now === null || isOlder(now, after)) now = atOf(after);
    return next;
  };
  /** After an answer that says nothing sure only a new page tells what the draft is. */
  const askWhenUnsure = ({ code }: Refused) => {
    if (!UNSURE.includes(code)) return;
    page = null;
    void ask();
  };

  // ---------- the text ----------

  const readWhenNeeded = () => {
    if (waiting === 0 && page && same(page, now) && !seen.draft?.done && !same(saved?.at, now) && !same(unread, now)) void inLine(readText);
  };
  const readText = async () => {
    const at = now;
    if (at === null) return;
    const answer = await fetch(addressOf(draftText, { draftId: at.draftId }), { headers: forWhom() })
      .then(async (file) => (file.ok ? { text: await file.text() } : ((await file.json()) as { error: Refused })))
      .catch(() => ({ error: { code: "noAnswer" } }));
    if ("error" in answer) {
      unread = at;
      const again = () => { unread = null; say({ problem: null }); readWhenNeeded(); };
      if (isStale(answer.error)) void ask();
      else if (!seen.problem) say({ problem: { error: answer.error, again } });
      return;
    }
    const text = answer.text.replace(/\r\n?/g, "\n"); // as the box writes it
    const kept = unsent() ? seen.text : text;
    saved = { text, at };
    say({ text: kept, ...(kept === text && { problem: null }) });
  };

  /** The page is asked again, because a route does not draw it. */
  const took = (draft: Draft) => {
    now = atOf(draft);
    say({ problem: null, ...(seen.draft && titlesOf(seen.draft) !== titlesOf(draft) && { wish: null }) }); // it was for the columns of before
    void ask();
  };
  const missed = (error: Refused, again: () => unknown) => {
    if (isStale(error) || error.code === "signedOut") resend = again; // the sign in reads the page again too
    if (isStale(error)) return void ask();
    askWhenUnsure(error);
    say({ problem: { error, again: CAN_GO_AGAIN.includes(error.code) ? again : null } });
  };

  const sendText = async (): Promise<void> => {
    const { text } = seen;
    if (text === null || !unsent()) return;
    const file = csv(text);
    if (!/[^\s;,]/.test(text)) return say({ problem: { error: null, again: null } });
    if (tooLarge(file)) return say({ problem: { error: tooLarge(file), again: null } });
    const answer = await sendFile(upload, { corrects: now?.draftId }, file);
    if (!answer.ok) {
      if (UNSURE.includes(answer.error.code)) saved = null; // it can be this text or the one before
      return missed(answer.error, () => inLine(sendText));
    }
    saved = { text, at: atOf(answer.data) };
    took(answer.data);
  };
  const type = (text: string) => {
    say({ text, problem: null });
    clearTimeout(typing);
    typing = setTimeout(() => {
      typing = undefined;
      void inLine(sendText);
    }, STILL);
  };

  /** Another file takes the place of everything. Its text comes back from the server, which knows how to read the old encodings. */
  const open = (file: Blob, name: string): Promise<void> => {
    say({ opening: name, problem: null, wish: null });
    return inLine(async () => {
      if (tooLarge(file)) return say({ opening: null, problem: { error: tooLarge(file), again: null } });
      const answer = await sendFile(upload, { fileName: name }, csv(file));
      if (!answer.ok) {
        say({ opening: null });
        return missed(answer.error, () => open(file, name));
      }
      saved = null;
      say({ opening: null, text: null });
      took(answer.data);
    });
  };

  // ---------- the columns, the cards and the yes ----------

  const saveColumns = async () => {
    const { wish } = seen;
    if (!wish || !now || !columnsReady) return;
    const before = now;
    const answer = await sendColumns({ draftId: before.draftId, ...wish });
    if (answer.ok) {
      moved(before, answer.data);
      taken = { wish, at: atOf(answer.data) };
      return;
    }
    askWhenUnsure(answer.error);
    if (seen.wish === wish) say({ wish: null });
    refuse(answer.error);
  };
  /** The columns wait while they are not `ready`. */
  const setColumns = (some: Partial<Columns>, ready: boolean) => {
    if (!seen.draft) return;
    const { separator, header, columns, day, kind } = seen.draft;
    say({ wish: { separator, header, fields: columns.map(({ field }) => field), day, kind, ...seen.wish, ...some } });
    columnsReady = ready;
    if (ready) void inLine(saveColumns);
  };

  /** Null when the rows on the page are not the ones of now: the same line could be another card. */
  const choose = (row: number, printingId: string | null) =>
    inLine(async () => {
      if (!now || !isFresh()) return null;
      const before = now;
      const answer = await sendChoice({ draftId: before.draftId, line: row, printingId });
      if (!answer.ok) askWhenUnsure(answer.error);
      else if (moved(before, { draftId: before.draftId, turn: answer.data.turn })) {
        page = now;
        say({ counts: answer.data.counts, rows: new Map(seen.rows).set(row, answer.data.row) });
      } else void ask();
      return answer;
    }, true);

  const bringIn = () =>
    inLine(async () => {
      if (!now || !isFresh()) return null;
      const answer = await sendYes(now);
      if (answer.ok) page = null; // the summary comes with the next page
      else askWhenUnsure(answer.error);
      return answer;
    });

  // ---------- the page ----------

  /** For each page that the server draws. One that was read before the last change says nothing: another one is on its way. */
  const show = (next: Draft | null) => {
    if (next && now && isOlder(next, now)) return;
    const closed = next !== null && next.done !== null;
    const keeps = !closed && (next !== null || unsent()); // without a draft, what was typed and never read
    page = now = next && atOf(next);
    unread = null;
    if (closed || next === null) saved = null;
    say({ draft: next, counts: null, rows: NO_ROWS, ...(!keeps && { text: closed ? null : "", problem: null }), ...((closed || next === null) && { wish: null }) });
    if (keeps) void resend?.();
    resend = null;
    readWhenNeeded();
  };

  return {
    listen: (tell: () => void) => { listeners.add(tell); return () => void listeners.delete(tell); },
    seen: () => seen,
    show, open, type, setColumns, choose, bringIn,
    /** Who leaves the page while it waits does not lose the last words. */
    leave: () => {
      if (typing === undefined) return;
      clearTimeout(typing);
      typing = undefined;
      void inLine(sendText);
    },
  };
}
export type Keeper = ReturnType<typeof keepDraft>;
