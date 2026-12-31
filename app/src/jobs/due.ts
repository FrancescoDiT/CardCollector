// What the service has to do now, decided from what is in the log and on the disk and not from a clock. So the same rule gives the right answer
// after a night with the server off, after a failure and after a run by hand.
import type { Game } from "./prices/files.ts";

/** The parts in the order of the work: what a part reads was written by the ones above it. */
export const WORK = [
  "sets ygoprodeck", "sets tcgdex", "sets scryfall", "sets mtgjson", "cards yugipedia", "rates ecb", "prices cardmarket", "value", "alerts", "notices", "cleanup",
] as const;
export type Name = (typeof WORK)[number];

/** A row of the log that has ended. `good` is `ok` or `partial`: the work is saved. */
export type Run = {
  source: string | null;
  job: string;
  /** Only for the prices, whose files count one by one: "2026-12-24/magic". */
  file: string | null;
  good: boolean;
  startedAt: Date;
  finishedAt: Date;
};

export type Facts = {
  now: Date;
  /** When the database started. After a restart of the server it is a moment ago. */
  databaseSince: Date;
  /** Of each job of each source, and of each file of the prices, the last good run and the last one that failed. The order does not matter. */
  runs: Run[];
  /** The saved files of the prices, "2026-12-24/magic", from the oldest. */
  files: string[];
  /** The games that have links to the products of Cardmarket. */
  linked: Game[];
  /** Somebody has days of the past to compute again, and has not changed anything for ten minutes. */
  pastDays: boolean;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The first good run of this job, started by hand, turns a part on. The others are always on, and the prices are turned on by the catalogue of their game. */
const TURNED_ON_BY: Partial<Record<Name, string>> = {
  "sets ygoprodeck": "cards", "sets tcgdex": "cards", "sets scryfall": "cards", "sets mtgjson": "sets", "cards yugipedia": "cards",
};
const WEEKLY: readonly Name[] = ["sets mtgjson", "cards yugipedia"];
/** What is due once a day is due again after a good run of these jobs. */
const AFTER: Partial<Record<Name, string[]>> = { value: ["prices", "rates"], alerts: ["prices"], notices: ["sets"] };
/** The source of the cards of each game. */
const CATALOGUE: Readonly<Record<Game, string>> = { yugioh: "ygoprodeck", pokemon: "tcgdex", magic: "scryfall" };

/** A day of the service goes from 06:30 to 06:30. The start of the current one, or of one before it. */
export function startOfDay(now: Date, daysAgo = 0): Date {
  const [hours, minutes] = (process.env.DAILY_TIME || "06:30").split(":").map(Number);
  const start = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hours, minutes);
  return start(daysAgo + (start(0) > now ? 1 : 0));
}

const latest = (runs: Run[]) => runs.reduce<Run | undefined>((last, run) => (last && last.startedAt >= run.startedAt ? last : run), undefined);
/** The last good run of a job. */
export const lastGood = ({ runs }: Facts, job: string, source: string | null = null) => latest(runs.filter((run) => run.good && run.job === job && run.source === source));

/** Whether the prices of a game can be loaded. Before the first import of its cards has ended they would find no link, count as loaded and never be read again. */
export const hasPrices = (facts: Facts, game: Game) => facts.linked.includes(game) && lastGood(facts, "cards", CATALOGUE[game]) !== undefined;

/** Whether the service does this part by itself. */
export function isOn(name: Name, facts: Facts): boolean {
  if (name === "prices cardmarket") return (Object.keys(CATALOGUE) as Game[]).some((game) => hasPrices(facts, game));
  const job = TURNED_ON_BY[name];
  return job === undefined || lastGood(facts, job, name.split(" ")[1]) !== undefined;
}

/**
 * Null when the part has nothing to do, otherwise its words (parts.ts). `byItself` is false when a person asks for what is due: then nothing waits.
 * Without it nothing starts around the nightly dump, nor just after a restart, when the dump that was missed can be at work.
 */
export function due(name: Name, facts: Facts, byItself = true): string[] | null {
  const { now, databaseSince, runs, pastDays } = facts;
  const time = now.getHours() * 60 + now.getMinutes();
  if (byItself && ((time >= 3 * 60 + 45 && time < 4 * 60 + 30) || now.getTime() - databaseSince.getTime() < 5 * MINUTE)) return null;

  /** One hour after a failure, counted from its end. */
  const waits = ({ finishedAt }: Run) => byItself && now.getTime() - finishedAt.getTime() < HOUR;
  if (name === "prices cardmarket") {
    const files = filesToLoad(facts).filter(({ failed }) => !failed || !waits(failed)).map(({ file }) => file);
    return files.length > 0 ? files : null;
  }

  if (!isOn(name, facts)) return null;
  const [job, source = null] = name.split(" ") as [string, string?];
  const failures = failuresOf(runs.filter((run) => run.source === source && (source !== null || run.job === job)));
  if (failures.length > 0) return failures.some(waits) ? null : [];

  const last = lastGood(facts, job, source);
  if (!last || last.startedAt < startOfDay(now, WEEKLY.includes(name) ? 6 : 0)) return [];
  const news = runs.some((run) => run.good && AFTER[name]?.includes(run.job) && run.finishedAt > last.startedAt);
  return news || (name === "value" && pastDays) ? [] : null;
}

/**
 * The jobs whose last run has failed, and still counts. After a good reading of the sets an older failure does not:
 * if its work was still needed that reading has started it again, and the new row says how it ended.
 */
function failuresOf(runs: Run[]): Run[] {
  const sets = latest(runs.filter(({ job, good }) => job === "sets" && good));
  return [...new Set(runs.map(({ job }) => job))]
    .map((job) => latest(runs.filter((run) => run.job === job))!)
    .filter(({ good, startedAt }) => !good && !(sets && sets.startedAt > startedAt));
}

/**
 * The files without a good row, each with its failure. A broken one is left out when a later one of its game has been good for three days, or it would be read
 * every hour for ever. When all of them fail none is left out: once the program is corrected it reads them all.
 */
function filesToLoad(facts: Facts): { file: string; failed: Run | undefined }[] {
  const runs = facts.runs.filter(({ job, file }) => job === "prices" && file !== null);
  const loaded = new Map(runs.filter(({ good }) => good).map((run) => [run.file!, run]));
  const failed = new Map(runs.filter(({ good }) => !good).map((run) => [run.file!, run]));
  const goodForDays = (after: string, game: string) =>
    [...loaded].some(([file, { finishedAt }]) => file > after && file.endsWith(`/${game}`) && facts.now.getTime() - finishedAt.getTime() >= 3 * DAY);
  return facts.files.flatMap((file) => {
    const game = file.split("/")[1] as Game;
    if (loaded.has(file) || !hasPrices(facts, game) || (failed.has(file) && goodForDays(file, game))) return [];
    return [{ file, failed: failed.get(file) }];
  });
}
