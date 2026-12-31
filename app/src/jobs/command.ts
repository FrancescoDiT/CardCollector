// What a command is, and how one that writes takes its turn.
import { alone, type Context } from "./context.ts";
import type { Part } from "./parts.ts";

export type Parts = Readonly<Record<string, Part>>;
/** `words` is what follows the name of the command. `stop` ends when the program has to stop. Answers with the number of the end (program.ts). */
export type Command = (words: string[], stop: AbortSignal, parts: Parts) => Promise<number>;

export function wrong(reason: string) {
  console.error(reason);
  return 2;
}

/** Does a work that writes, with the lock of the programs, and answers with the number of the end. */
export async function inTurn(stop: AbortSignal, work: (context: Context) => Promise<unknown>): Promise<number> {
  let failed = false;
  const mine = await alone(stop, async (context) => {
    await work(context);
    failed = context.failed;
  });
  if (!mine) console.error("Another program is working");
  return !mine ? 3 : failed ? 1 : 0;
}
