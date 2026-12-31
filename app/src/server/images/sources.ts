// The sites where the pictures come from, and how much each one is asked. YGOPRODeck can ban who downloads too much, and a source that is down must not
// keep the pages waiting.
import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import { line } from "../operation.ts";

/** The only hosts that the server ever asks, with the source of each one. A wrong row of the catalogue must not make it read an address of the house. */
const HOSTS: ReadonlyMap<string, string> = new Map([
  ["images.ygoprodeck.com", "ygoprodeck"],
  ["assets.tcgdex.net", "tcgdex"],
  ["cards.scryfall.io", "scryfall"],
  ["svgs.scryfall.io", "scryfall"],
]);

const AT_ONCE = 2;
const IN_A_SECOND = 10;
const LONGEST_ANSWER = 10_000;
const MOST_BYTES = 5 * 1024 * 1024;
const MOST_REDIRECTS = 3;
const MINUTE = 60_000;

/** The source of an address, or null when it is not of any of them. */
export function sourceOf(address: string): string | null {
  const url = URL.parse(address);
  return url?.protocol === "https:" ? (HOSTS.get(url.host) ?? null) : null;
}

// ---------- the limits of a source ----------

type Limits = {
  open: number;
  /** Who waits for a place, in the order of arrival. */
  line: (() => void)[];
  /** When the last ones began, the oldest first. */
  begun: number[];
  /** One after the other, without a good answer in between. */
  failures: number;
  /** Until then nobody asks it. */
  closedUntil: number;
};

// Next.js puts the start of the app and its routes in different bundles, and each one has a copy of its own of this file.
const kept = globalThis as typeof globalThis & { pictureSources?: Map<string, Limits> };
const sources = (kept.pictureSources ??= new Map());

function limitsOf(source: string): Limits {
  let limits = sources.get(source);
  if (!limits) sources.set(source, (limits = { open: 0, line: [], begun: [], failures: 0, closedUntil: 0 }));
  return limits;
}

/** The source has refused us or is in trouble, and is left alone for a while. */
export const isClosed = (source: string) => Date.now() < limitsOf(source).closedUntil;

function close(source: string, minutes: number, reason: string) {
  const limits = limitsOf(source);
  limits.failures = 0;
  limits.closedUntil = Math.max(limits.closedUntil, Date.now() + minutes * MINUTE);
  line({ source, result: "left alone", minutes, reason });
}

function hasFailed(source: string, reason: string) {
  if (++limitsOf(source).failures >= 5) close(source, 10, reason);
}

/** Waits for a place, and for the moment when the source can be asked. False when it is left alone, also since a moment ago. */
async function enter(source: string): Promise<boolean> {
  if (isClosed(source)) return false;
  const limits = limitsOf(source);
  if (limits.open < AT_ONCE) limits.open++;
  else await new Promise<void>((next) => limits.line.push(next)); // the place passes from one to the next
  if (!isClosed(source)) {
    const start = Math.max(Date.now(), limits.begun.length < IN_A_SECOND ? 0 : limits.begun[0]! + 1000);
    limits.begun = [...limits.begun, start].slice(-IN_A_SECOND);
    if (start > Date.now()) await sleep(start - Date.now());
    if (!isClosed(source)) return true;
  }
  leave(source);
  return false;
}
function leave(source: string) {
  const limits = limitsOf(source);
  const next = limits.line.shift();
  if (next) next();
  else limits.open--;
}

// ---------- one request ----------

/** An answer that is neither a picture nor a 404. `minutes` is how long the source wants to be left alone. */
class Failure extends Error {
  readonly minutes: number;
  constructor(reason: string, minutes = 0) {
    super(reason);
    this.minutes = minutes;
  }
}

async function download(source: string, address: string): Promise<Buffer | null> {
  const signal = AbortSignal.timeout(LONGEST_ANSWER);
  for (let at = address, redirects = 0; redirects <= MOST_REDIRECTS; redirects++) {
    const answer = await fetch(at, { headers: { "User-Agent": "cardcollector/0.1", Accept: "*/*" }, redirect: "manual", cache: "no-store", signal });
    const next = answer.status >= 300 && answer.status < 400 ? answer.headers.get("location") : null;
    if (answer.ok) return bodyOf(answer);
    await answer.body?.cancel();
    if (answer.status === 404) return null;
    if (next === null) throw new Failure(`answered ${answer.status}`, answer.status === 403 || answer.status === 429 ? 60 : 0);
    at = URL.parse(next, at)?.href ?? "";
    if (sourceOf(at) !== source) throw new Failure("redirected to another site");
  }
  throw new Failure("redirected too many times");
}

async function bodyOf({ body }: Response): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  if (body) {
    for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > MOST_BYTES) throw new Failure("the file is too large");
      parts.push(part);
    }
  }
  return Buffer.concat(parts);
}

/**
 * Asks a source for a picture, inside its limits. `open` makes something of the bytes, and fails when they are not a picture: a source in trouble can answer 200
 * with a page of its own. "none" is a picture that does not exist, "failed" a bad answer, "closed" a source that is left alone, which was not asked.
 */
export async function ask<Opened extends object>(address: string, open: (bytes: Buffer) => Promise<Opened>): Promise<Opened | "none" | "failed" | "closed"> {
  const source = sourceOf(address);
  if (!source) return "none";
  if (!(await enter(source))) return "closed";
  try {
    const bytes = await download(source, address).finally(() => leave(source));
    const opened = bytes ? await open(bytes) : "none";
    limitsOf(source).failures = 0;
    return opened;
  } catch (error) {
    const { message, cause } = error as Error; // without an answer `fetch` says why in its cause
    const reason = cause instanceof Error ? `${message}: ${cause.message}` : message;
    if (error instanceof Failure && error.minutes > 0) close(source, error.minutes, reason);
    else hasFailed(source, reason);
    return "failed";
  }
}
