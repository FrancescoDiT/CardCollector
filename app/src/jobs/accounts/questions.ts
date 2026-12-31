import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Gives what was typed, or null when nobody answers any more: Ctrl-C, or the end of the input. With `secret` the terminal does not show it. */
export type Ask = (question: string, secret?: boolean) => Promise<string | null>;

/** Asks on the terminal, one line for each question. It reads a pipe too. */
export async function asking<Answer>(stop: AbortSignal, work: (ask: Ask) => Promise<Answer>): Promise<Answer> {
  let hidden = false;
  const output = new Writable({
    write(text, _, done) {
      if (!hidden) process.stdout.write(text);
      done();
    },
  });
  const terminal = process.stdin.isTTY;
  const lines = createInterface({ input: process.stdin, output, terminal, signal: stop });
  const typed = lines[Symbol.asyncIterator](); // from now on it keeps the lines that arrive before their question
  try {
    return await work(async (question, secret = false) => {
      if (terminal) {
        lines.setPrompt(question); // it is written again when what is typed is corrected
        lines.prompt();
      } else process.stdout.write(question);
      hidden = secret;
      const { value, done } = await typed.next();
      if (hidden && terminal) process.stdout.write("\n"); // the one of Enter was hidden too
      hidden = false;
      return done ? null : value;
    });
  } finally {
    lines.close();
  }
}
