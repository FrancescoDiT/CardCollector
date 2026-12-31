// The command `status`: when each part worked the last time, and the free space. Docker asks it once an hour (compose.yaml).
import { db } from "@/server/db.ts";
import { freeSpace, linesOf } from "@/server/health/lines.ts";
import type { Parts } from "./command.ts";
import { hasPrices, isOn, lastGood, WORK, type Facts } from "./due.ts";
import { readFacts } from "./facts.ts";

/** They need nobody to start them the first time, so after the first pass they have run. */
const BY_THEMSELVES = ["rates ecb", "value", "alerts", "notices", "cleanup"];

const moment = (at: Date) => at.toLocaleString("sv"); // 2026-12-25 06:31:07

/** 1 when something does not work. Not for the lines of `backup`, which is another service and says it by itself. */
export async function status(parts: Parts): Promise<number> {
  const facts = await readFacts(db);
  const problems = (await linesOf(db)).filter(({ part }) => part !== "backup" && part !== "restoreTest");
  const never = BY_THEMSELVES.filter((name) => name in parts && !facts.runs.some(({ job }) => job === name.split(" ")[0]));

  for (const name of WORK) if (name in parts) for (const [what, how] of stateOf(name, facts)) console.log(`${what.padEnd(26)}${how}`);
  const free = await freeSpace().catch(() => null);
  console.log(`${"free space".padEnd(26)}${free === null ? "the folder of the photos cannot be read" : `${Math.floor(free * 100)}%`}`);
  for (const { part, game, lastGood: last } of problems) console.log(`PROBLEM  ${[part, game].filter(Boolean).join(" ")}${last ? `, it last worked on ${moment(last)}` : ""}`);
  for (const name of never) console.log(`PROBLEM  ${name} has never run`);
  return problems.length + never.length > 0 ? 1 : 0;
}

/** The prices have a line for each game, because each one has its own files. */
function stateOf(name: (typeof WORK)[number], facts: Facts): [what: string, how: string][] {
  if (name === "prices cardmarket") {
    return (["yugioh", "pokemon", "magic"] as const).map((game) => {
      const last = facts.runs.filter(({ good, file }) => good && file?.endsWith(`/${game}`)).map(({ finishedAt }) => finishedAt.getTime());
      const state = how(hasPrices(facts, game), last.length > 0 ? new Date(Math.max(...last)) : undefined);
      return [`${name} ${game}`, game === "yugioh" && !facts.linked.includes(game) ? `${state}: link its sets with match` : state]; // no import does it
    });
  }
  const [job, source] = name.split(" ") as [string, string?];
  return [[name, how(isOn(name, facts), lastGood(facts, job, source)?.finishedAt)]];
}
const how = (on: boolean, last: Date | undefined) => `${last ? moment(last) : "never"}${on ? "" : ", not turned on"}`;
