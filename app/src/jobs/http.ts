// The only way to ask a source something. Each source has its pace, and an error that can go away by itself is tried again.
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

/** The source answered with an error, or did not answer. `status` is null when there was no answer. */
export class SourceError extends Error {
  readonly status: number | null;
  constructor(address: string, reason: string, status: number | null = null, cause?: unknown) {
    super(`${address}: ${reason}`, { cause });
    this.status = status;
  }
}

type Options = {
  /** Requests in a second, 0.5 for one every two seconds. Also those that start together wait for their turn. */
  perSecond: number;
  signal: AbortSignal;
  /** Between brackets in the User-Agent, for a source that wants to know whom to write to. */
  contact?: string;
  headers?: Record<string, string>;
  /** The milliseconds without a new byte after which the source does not answer. A large file can take longer than this. */
  silence?: number;
  /** The milliseconds before each new try. After the last one the error stays. */
  waits?: number[];
  /** The least milliseconds after a 429, also when the answer says less. */
  afterTooMany?: number;
};

const MINUTE = 60_000;
/** Who asks to wait longer has closed the door, and a program does not stand in front of it: the next pass tries again. */
const LONGEST_WAIT = 10 * MINUTE;

export type Source = ReturnType<typeof source>;

/** Make one for each source and each run, and use it for all its requests: the pace is of the whole run. */
export function source({ perSecond, signal, contact, headers = {}, silence = 30_000, waits = [2_000, 10_000, 30_000], afterTooMany = MINUTE }: Options) {
  const all = { "User-Agent": `cardcollector/0.1${contact ? ` (${contact})` : ""}`, Accept: "*/*", ...headers };
  const pause = (ms: number) => sleep(ms, undefined, { signal }).catch(() => { throw signal.reason; });

  /** When the next request can start. After a 429 it is later, also for those that are already in line. */
  let free = 0;
  let line = Promise.resolve();
  function turn(): Promise<void> {
    const mine = line.then(async () => {
      for (let wait = free - Date.now(); wait > 0; wait = free - Date.now()) await pause(wait);
      free = Date.now() + 1000 / perSecond;
    });
    line = mine.catch(() => {});
    return mine;
  }

  /** One request, with its body: a file cut in the middle is an error like the others. */
  async function once<T>(address: string, read: (bytes: AsyncIterable<Uint8Array>) => Promise<T>): Promise<T> {
    const silent = new AbortController();
    const timer = setTimeout(() => silent.abort(new Error(`nothing for ${silence / 1000} seconds`)), silence);
    try {
      const answer = await fetch(address, { headers: all, signal: AbortSignal.any([signal, silent.signal]) });
      if (!answer.ok) {
        await answer.body?.cancel();
        throw Object.assign(new SourceError(address, `answered ${answer.status}`, answer.status), { retryAfter: answer.headers.get("retry-after") });
      }
      return await read((async function* () {
        if (!answer.body) return;
        for await (const part of answer.body as unknown as AsyncIterable<Uint8Array>) {
          timer.refresh();
          yield part;
        }
      })());
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      if (error instanceof SourceError) throw error;
      if (silent.signal.aborted) throw new SourceError(address, (silent.signal.reason as Error).message);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function ask<T>(address: string, read: Parameters<typeof once<T>>[1]): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      await turn();
      try {
        return await once(address, read);
      } catch (error) {
        if (signal.aborted) throw error;
        // Without an answer `fetch` throws a TypeError, whose cause says why. What fails in `read`, such as a full disk, is not of the source.
        const failed = error instanceof SourceError ? error : error instanceof TypeError ? new SourceError(address, reasonOf(error), null, error) : null;
        if (!failed) throw error;
        const wait = waitOf(failed, waits[attempt]);
        if (wait === null) throw failed;
        if (failed.status === 429) free = Math.max(free, Date.now() + wait);
        else await pause(wait);
      }
    }
  }

  function waitOf({ status, retryAfter }: SourceError & { retryAfter?: string | null }, wait: number | undefined): number | null {
    if (wait === undefined || (status !== null && status !== 429 && status < 500)) return null;
    if (status !== 429) return wait;
    const said = retryAfter ? (/^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now()) : 0;
    const least = Math.max(said || 0, afterTooMany);
    return least > LONGEST_WAIT ? null : least;
  }

  const text = (address: string) =>
    ask(address, async (bytes) => {
      const parts: Uint8Array[] = [];
      for await (const part of bytes) parts.push(part);
      return Buffer.concat(parts).toString("utf8");
    });
  const json = async <T>(address: string): Promise<T> => {
    const answer = await text(address);
    try {
      return JSON.parse(answer) as T;
    } catch (error) {
      throw new SourceError(address, "answered with something that is not JSON", null, error);
    }
  };
  return {
    text,
    /** The type is only what the caller expects: check what is used. */
    json,
    /** The same, or null when the source does not have it (404). */
    jsonIfThere: <T>(address: string): Promise<T | null> =>
      json<T>(address).catch((error: unknown) => {
        if (error instanceof SourceError && error.status === 404) return null;
        throw error;
      }),
    /** Saves a file of any size. The file is there only when it is whole. */
    async save(address: string, path: string): Promise<void> {
      const partial = `${path}.partial`;
      await mkdir(dirname(path), { recursive: true });
      try {
        await ask(address, (bytes) => pipeline(Readable.from(bytes), createWriteStream(partial, { flush: true })));
        await rename(partial, path);
      } finally {
        await rm(partial, { force: true });
      }
    },
  };
}

function reasonOf(error: Error): string {
  const { cause } = error;
  return cause instanceof Error ? cause.message || ((cause as { code?: string }).code ?? error.message) : error.message;
}
