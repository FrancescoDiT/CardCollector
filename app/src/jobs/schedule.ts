// The commands `schedule` and `now`: what is due, one part after the other.
import { setTimeout as sleep } from "node:timers/promises";
import { line } from "@/server/operation.ts";
import type { Parts } from "./command.ts";
import { alone, type Context } from "./context.ts";
import { due, WORK } from "./due.ts";
import { readFacts } from "./facts.ts";

const MINUTES = 60_000;

/** After each part it reads the facts again: the part has written something new, and an import of hours can end near the nightly dump. */
export async function pass(context: Context, parts: Parts, byItself: boolean): Promise<void> {
  let facts = await readFacts(context.db);
  for (const name of WORK) {
    const part = parts[name];
    const words = due(name, facts, byItself);
    if (!part || !words) continue;
    try {
      await part(context, words);
    } catch (error) {
      // Outside every row of the log. The next part goes on, unless the database is not there any more.
      context.failed = true;
      line({ part: name, result: "failed", error: String(error) });
    }
    context.signal.throwIfAborted();
    facts = await readFacts(context.db);
  }
}

/** Every five minutes, until it is stopped. With the database off, or with another program at work, the next pass tries again. */
export async function schedule(parts: Parts, stop: AbortSignal): Promise<number> {
  while (!stop.aborted) {
    try {
      await alone(stop, (context) => pass(context, parts, true));
    } catch (error) {
      if (!stop.aborted) line({ command: "schedule", result: "failed", error: String(error) });
    }
    await sleep(5 * MINUTES, undefined, { signal: stop }).catch(() => {});
  }
  return 0;
}
