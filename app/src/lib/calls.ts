// How a screen calls the server. What gets no answer is a value like every refusal, so no screen can forget it, and what was saved is never saved twice.
import { unstable_isUnrecognizedActionError as fromOldPage } from "next/navigation";
import { useState } from "react";
import type { Call, FileRoute, InputOf, Operation, Reading, Result, Writing } from "@/contracts/core.ts";
import { addressOf } from "./address-of.ts";
import { DRAWN_FOR } from "./asked.ts";
import { appUpdated } from "./build.ts";
import { keepFile } from "./keep-file.ts";
import { newId } from "./new-id.ts";
import { askToSignIn } from "./session-ended.ts";

/**
 * Two codes that only the browser can give. `noAnswer`: there is no connection, or the server is starting again. A change may have been saved.
 * `oldPage`: the app was updated after this page was opened, so only loading it again helps.
 */
type Unanswered = { ok: false; error: { code: "noAnswer" | "oldPage"; details: Record<never, never> } };
export type Answer<Op extends Operation> = Result<Op> | Unanswered;
const unanswered = (code: Unanswered["error"]["code"]): Unanswered => ({ ok: false, error: { code, details: {} } });
export { addressOf };

/** The person for whom the server has drawn this page. The root layout says it (live.tsx), and every call carries it. */
let drawnFor: string | null = null;
export const setDrawnFor = (who: string | null) => void (drawnFor = who);
/** The same person, for what the browser keeps for each one. */
export const whoIsHere = () => drawnFor;

/** What the shell does after a press of the person, and never after what the browser asks by itself: a small window to sign in, or the line of an old page. */
function pressed<Answer extends { ok: boolean; error?: { code: string } }>(answer: Answer, asksToSignIn = true): Answer {
  if (asksToSignIn && answer.error?.code === "signedOut") askToSignIn();
  if (answer.error?.code === "oldPage") appUpdated();
  return answer;
}

// ---------- writings ----------

export type Action<Op extends Writing> = (call: Call<Op>, drawnFor: string | null) => Promise<Result<Op>>;

/** The refusals after which nobody knows whether the change was saved. */
export const UNSURE: readonly string[] = ["noAnswer", "busy", "unexpected"];

/**
 * Calls a Server Action, always with the right number: `const add = useSender(addCopies)`, then `await add(input)`.
 * After an answer that says nothing sure, the same input sent again has the same `changeId`, so what was saved the first time is not saved twice.
 * An input that has changed, or a press after a clear answer, is another change.
 * `asksToSignIn: false` is for a change that ends the sessions, because after a lost answer `signedOut` can mean that it was done.
 */
export function sender<Op extends Writing>(action: Action<Op>, { asksToSignIn = true } = {}) {
  const unsure = new Map<string, string[]>(); // more than one for the same input: two presses of a counter can both lose their answer
  return async (input: InputOf<Op>): Promise<Answer<Op>> => {
    const written = JSON.stringify(input);
    const changeId = unsure.get(written)?.shift() ?? newId(); // taken away, so two quick presses are two changes
    const answer: Answer<Op> = await action({ changeId, input }, drawnFor).catch((error: unknown) => unanswered(fromOldPage(error) ? "oldPage" : "noAnswer"));
    pressed(answer, asksToSignIn);
    // `signedOut` does not say whether the press before this one was saved, so the number stays.
    const others = unsure.get(written) ?? [];
    if (answer.ok || ![...UNSURE, "signedOut"].includes(answer.error.code)) unsure.clear();
    else others.push(changeId);
    if (others.length > 0) unsure.set(written, others);
    return answer;
  };
}
/** One for each form or button, as long as it is on the screen. */
export const useSender = <Op extends Writing>(action: Action<Op>, options?: Parameters<typeof sender>[1]) => useState(() => sender(action, options))[0];

// ---------- live readings and files ----------

/** For whom the page was drawn, for the server. */
export const forWhom = (): HeadersInit => (drawnFor === null ? {} : { [DRAWN_FOR]: drawnFor });

async function fetched<Op extends Reading | FileRoute>(address: string, options: RequestInit): Promise<Answer<Op>> {
  try {
    return await (await fetch(address, { ...options, headers: forWhom() })).json();
  } catch {
    return unanswered("noAnswer"); // also when a proxy answers with a page of its own
  }
}

/** A live reading. The signal cancels it when a newer one starts: then the answer is null, and there is nothing to show. */
export async function read<Op extends Reading>({ name }: Op, input: InputOf<Op>, signal?: AbortSignal): Promise<Answer<Op> | null> {
  const answer = await fetched<Op>(`/api/read/${name}?${new URLSearchParams({ input: JSON.stringify(input) })}`, { signal });
  return signal?.aborted ? null : answer;
}

/** For the routes that are not only read. There is no file where the contract sends none (`images.readAgain`). */
export const sendFile = async <Op extends FileRoute>(contract: Op, input: InputOf<Op>, file?: Blob) =>
  pressed(await fetched<Op>(addressOf(contract, input), { method: "POST", body: file }));

/** A line that has moved nothing for this long is a lost one. A telephone that leaves the house does not say it. */
const SILENCE = 45_000;
/** `sendFile` for a large file from a telephone: `tell` hears how much of it has gone, from 0 to 1. `fetch` does not know it. */
export async function sendLargeFile<Op extends FileRoute>(contract: Op, input: InputOf<Op>, file: Blob, tell: (part: number) => void): Promise<Answer<Op>> {
  const answer = await new Promise<Answer<Op>>((resolve) => {
    const request = new XMLHttpRequest();
    let silence: ReturnType<typeof setTimeout>;
    const moves = () => { clearTimeout(silence); silence = setTimeout(() => request.abort(), SILENCE); };
    request.open("POST", addressOf(contract, input));
    for (const [name, value] of new Headers(forWhom())) request.setRequestHeader(name, value);
    request.responseType = "json"; // null when it is something else, like the page of a proxy
    request.upload.onprogress = ({ loaded, total }) => { moves(); tell(loaded / total); };
    request.onloadend = () => { clearTimeout(silence); resolve(request.response ?? unanswered("noAnswer")); };
    moves();
    request.send(file);
  });
  return pressed(answer);
}

/**
 * A file to keep: the browser saves it with the name that the server gave it. A refusal is a value like the others, and so is a file that stops in the
 * middle (`noAnswer`). A link would put the refusal in place of the app, as a line of JSON.
 */
export async function saveFile<Op extends FileRoute>(contract: Op, input: InputOf<Op>): Promise<{ ok: true } | Exclude<Answer<Op>, { ok: true }>> {
  try {
    const answer = await fetch(addressOf(contract, input), { headers: forWhom() });
    if (!answer.ok) return pressed(await answer.json());
    const file = answer.headers.get("Content-Disposition");
    if (file === null) return unanswered("noAnswer"); // the page of a proxy
    keepFile(await answer.blob(), /filename="([^"]+)"/.exec(file)?.[1] ?? "");
    return { ok: true };
  } catch {
    return unanswered("noAnswer");
  }
}
