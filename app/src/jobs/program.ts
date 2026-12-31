// The commands, and the number with which each one ends: 0 all right, 1 something failed, 2 a wrong command, 3 another program is working.
import { line } from "@/server/operation.ts";
import { password, unblock } from "./accounts/commands.ts";
import { match } from "./catalogue/yugioh/match/match.ts";
import { inTurn, wrong, type Command, type Parts } from "./command.ts";
import { WrongWords } from "./context.ts";
import { imports } from "./parts.ts";
import { pass, schedule } from "./schedule.ts";
import { status } from "./status.ts";

/** The name of the part is in the first words, one or two. Of the prices and the rates the job is enough, because each one has only one source. */
async function start(kind: string, parts: Parts, words: string[], stop: AbortSignal): Promise<number> {
  const [job = "", source = ""] = words;
  const names = Object.keys(parts);
  const ofJob = names.filter((name) => name.startsWith(`${job} `));
  const name = [`${job} ${source}`, job].find((one) => names.includes(one)) ?? (ofJob.length === 1 ? ofJob[0] : undefined);
  if (name === undefined) return wrong(`Unknown ${kind}: ${words.join(" ") || "none"}. There are: ${names.join(", ") || "none"}`);
  return inTurn(stop, (context) => parts[name]!(context, words.slice(name === `${job} ${source}` ? 2 : 1)));
}

const COMMANDS: Readonly<Record<string, Command>> = {
  /** The service: every five minutes what is due. */
  schedule: (_, stop, parts) => schedule(parts, stop),
  /** What is due, at once, also what failed a moment ago. */
  now: (_, stop, parts) => inTurn(stop, (context) => pass(context, parts, false)),
  /** `run <job> [source]`: that part, due or not. */
  run: (words, stop, parts) => start("part", parts, words, stop),
  /** `import <source>`: what only a person starts. */
  import: (words, stop) => start("import", imports, words, stop),
  /** The links from Yu-Gi-Oh! to Cardmarket, which a person confirms. */
  match,
  status: (_, __, parts) => status(parts),
  password,
  unblock,
};

export async function program([name = "", ...words]: string[], parts: Parts): Promise<number> {
  if (!Object.hasOwn(COMMANDS, name)) return wrong(`Unknown command: ${name || "none"}. There are: ${Object.keys(COMMANDS).join(", ")}`);
  const missing = ["DATABASE_URL", "DATA_DIR"].filter((one) => !process.env[one]);
  if (missing.length > 0) return wrong(`Missing in the environment: ${missing.join(", ")}`);
  const stop = new AbortController();
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => stop.abort(new Error("stopped before the end")));
  try {
    return await COMMANDS[name]!(words, stop.signal, parts);
  } catch (error) {
    if (error instanceof WrongWords) return wrong(error.message);
    // What is outside every row, for example a database that is off. No failure is recorded.
    line({ command: name, result: "failed", error: String(error) });
    return 1;
  }
}
