// The state of the sources for the settings, and the lines for the bell of the administrator, from the log of the programs.
import { beforeEach, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import * as health from "@/server/health/health.ts";
import { work } from "@/server/health/lines.ts";
import { asOwner } from "./cards.ts";
import { anna, done, mario, refused } from "./help.ts";

const disk = vi.hoisted(() => ({ free: 50 }));
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  statfs: () => (disk.free < 0 ? Promise.reject(new Error("ENOENT")) : Promise.resolve({ bavail: disk.free, blocks: 1000 })),
}));

type Row = { job: string; source: string | null; game: string | null; status: string; from: number; to: number | null };
const HOUR = 1 / 24;
/** "sets scryfall", "prices cardmarket magic" or "value", with the days since its start. It took a minute, or that part of a day. */
const run = (name: string, daysAgo: number, status = "ok", took = HOUR / 60): Row => {
  const [job, source = null, game = null] = name.split(" ") as [string, string?, string?];
  return { job, source, game, status, from: daysAgo, to: status === "running" ? null : daysAgo - took };
};
const failed = (name: string, daysAgo: number, took?: number) => run(name, daysAgo, "failed", took);

/** The whole log is these rows. The days are the same for all of them, also when the test is slow. */
const start = Date.now();
const log = (rows: Row[]) =>
  asOwner(async (owner) => {
    await owner.query("TRUNCATE ingest.sync_run");
    await owner.query(
      `INSERT INTO ingest.sync_run (job, source_id, status, started_at, finished_at, stats)
       SELECT job, (SELECT source_id FROM ingest.source WHERE code = source), status, "from", "to", CASE WHEN game IS NULL THEN '{}' ELSE jsonb_build_object('game', game) END
         FROM jsonb_to_recordset($1) AS r (job text, source text, game text, status text, "from" timestamptz, "to" timestamptz) ORDER BY "from"`,
      [JSON.stringify(rows.map((row) => ({ ...row, from: moment(row.from), to: row.to === null ? null : moment(row.to) })))],
    );
  });
const moment = (daysAgo: number) => new Date(start - daysAgo * 86_400_000).toISOString();
const ended = (row: Row) => moment(row.to!);

/** Every part worked this morning. */
const GOOD = [
  ...["ygoprodeck", "tcgdex", "scryfall", "mtgjson", "yugipedia"].map((source) => run(`sets ${source}`, 0.3)), ...["ygoprodeck", "tcgdex", "scryfall", "yugipedia"].map((source) => run(`cards ${source}`, 0.29)),
  ...["yugioh", "pokemon", "magic"].map((game) => run(`prices cardmarket ${game}`, 0.28)), run("rates ecb", 0.27), run("value", 0.26), run("alerts", 0.25), run("notices", 0.24), run("cleanup", 0.23),
  run("backup", 0.4), run("restore_test", 5),
];
const lines = async () => done(await health.problems(mario, {})).data.problems;
const line = (part: string, game: string | null = null, last: Row | null = null) => ({ part, game, lastGood: last && ended(last) });
/** The lines with these rows after a good morning, less the rows of the works that are named. */
async function linesWith(rows: Row[], ...less: string[]) {
  await log([...GOOD.filter(({ job, source, game }) => !less.includes([job, source, game].filter(Boolean).join(" "))), ...rows]);
  return lines();
}

beforeEach(() => void (disk.free = 500));
vi.spyOn(console, "log").mockImplementation(() => {});

test("a normal morning, and a computer without the daily programs, have no line", async () => {
  expect(await linesWith([])).toEqual([]);
  await log([]);
  expect(await lines()).toEqual([]);
});

test("only the administrator sees the lines", async () => {
  await linesWith([failed("restore_test", 1)]);
  expect(await health.problems(anna, {})).toEqual(refused("notFound"));
});

test("a part has a line when it has gone on failing for three days", async () => {
  const works = [["sets ygoprodeck", "catalogue", "yugioh"], ["cards yugipedia", "catalogue", "yugioh"], ["cards tcgdex", "catalogue", "pokemon"], ["migrations scryfall", "catalogue", "magic"],
    ["rates ecb", "rates", null], ["value", "value", null], ["alerts", "alerts", null], ["notices", "notices", null], ["cleanup", "cleanup", null]] as const;
  for (const [name, part, game] of works) {
    const good = run(name, 6);
    const since = (days: number) => [good, failed(name, days), failed(name, 1), failed(name, 0.1)];
    expect(await linesWith(since(2.99), name), name).toEqual([]);
    expect(await linesWith(since(3.01), name), name).toEqual([line(part, game, good)]);
    expect(await linesWith([...since(3.01), run(name, 0.05)], name), name).toEqual([]);
    // it never worked, as after a first import that failed
    expect(await linesWith([failed(name, 3.01)], name, `sets ${name.split(" ")[1]}`), name).toEqual([line(part, game)]);
  }
});

test("a line stays while the next try is at work, and a failure that was over is not its beginning", async () => {
  const good = [run("sets tcgdex", 6), run("cards tcgdex", 5.9)];
  const trouble = [1, 2, 3, 4].flatMap((days) => [run("sets tcgdex", days), failed("cards tcgdex", days - 0.01)]);
  const less = ["sets tcgdex", "cards tcgdex"];
  expect(await linesWith([...good, ...trouble], ...less)).toEqual([line("catalogue", "pokemon", good[1])]);
  expect(await linesWith([...good, ...trouble, run("sets tcgdex", 0.1), run("cards tcgdex", 0.09, "running")], ...less)).toEqual([line("catalogue", "pokemon", good[1])]);
  // a good reading of the sets that did not need the cards ends the trouble
  expect(await linesWith([...good, ...trouble, run("sets tcgdex", 0.1)], ...less)).toEqual([]);
  const old = [failed("cards tcgdex", 5), run("sets tcgdex", 4), run("sets tcgdex", 3), run("sets tcgdex", 0.1), failed("cards tcgdex", 0.09)];
  expect(await linesWith([...good, ...old], ...less)).toEqual([]);
});

test("the prices have a line for each game without a good file for three days, also when nothing failed", async () => {
  const at = (days: number) => run("prices cardmarket magic", days, "ok", 0);
  expect(await linesWith([at(2.99)], "prices cardmarket magic")).toEqual([]);
  expect(await linesWith([at(3.01)], "prices cardmarket magic")).toEqual([line("prices", "magic", at(3.01))]);
  expect(await linesWith([at(3.01), failed("prices cardmarket magic", 0.1)], "prices cardmarket magic")).toEqual([line("prices", "magic", at(3.01))]);
  // a broken file with a good one after it, and a program that was killed
  expect(await linesWith([failed("prices cardmarket magic", 0.285)])).toEqual([]);
});

test("the service has one line instead of the ones of its parts, but not of those of the backup", async () => {
  const night = (days: number) => [run("alerts", days), failed("value", days + 0.1), failed("value", days + 4), failed("rates ecb", days + 4), run("prices cardmarket magic", days + 1), failed("restore_test", 1)];
  await log(night(2.99));
  expect(await lines()).toEqual([line("prices", "magic", run("prices cardmarket magic", 3.99)), line("rates"), line("value"), line("restoreTest")]);
  await log(night(3.01));
  expect(await lines()).toEqual([{ part: "jobs", game: null, lastGood: moment(3.01) }, line("restoreTest")]);
});

test("the backup has a line after two days, and the restore test at once", async () => {
  const at = (days: number) => run("backup", days, "ok", 0);
  expect(await linesWith([at(1.99), failed("backup", 0.4)], "backup")).toEqual([]);
  expect(await linesWith([at(2.01)], "backup")).toEqual([line("backup", null, at(2.01))]);
  expect(await linesWith([failed("backup", 0.4)], "backup")).toEqual([line("backup")]);
  const last = run("restore_test", 5);
  expect(await linesWith([failed("restore_test", 0.1)])).toEqual([line("restoreTest", null, last)]);
  expect(await linesWith([failed("restore_test", 7)])).toEqual([]);
});

test("the disk has a line with less than a tenth free, or when it does not answer", async () => {
  await log([]);
  for (const [free, there] of [[100, false], [99, true], [-1, true]] as const) {
    disk.free = free;
    expect(await lines(), String(free)).toEqual(there ? [line("disk")] : []);
  }
});

test("each source has its state, and the settings are for everybody", async () => {
  const states = async () => Object.fromEntries(done(await health.sources(anna, {})).data.sources.map(({ source, state, lastGood }) => [source, [state, lastGood]]));
  await log([]);
  expect(done(await health.sources(anna, {})).data).toEqual({ sources: ["cardmarket", "scryfall", "tcgdex", "ygoprodeck"].map((source) => ({ source, state: "never", lastGood: null })), pricesSince: null });
  const [sets, cards] = [run("sets scryfall", 0.3), run("cards scryfall", 3.5)];
  const magic = run("prices cardmarket magic", 0.2);
  await log([sets, cards, magic, run("prices cardmarket pokemon", 0.3), failed("cards cardmarket", 0.1), run("sets tcgdex", 1), failed("cards tcgdex", 0.9), run("sets ygoprodeck", 3.01)]);
  expect(await states()).toEqual({ scryfall: ["ok", ended(sets)], cardmarket: ["ok", ended(magic)], tcgdex: ["problem", null], ygoprodeck: ["problem", ended(run("sets ygoprodeck", 3.01))] });
  // one game without a good file is a problem also when the other two are good, and a match by hand does not hide it
  const old = run("prices cardmarket pokemon", 3.5);
  await log([magic, old, run("cards cardmarket", 0.1)]);
  expect((await states()).cardmarket).toEqual(["problem", ended(old)]);
});

test("the first day with prices", async () => {
  await log([]);
  await asOwner((owner) =>
    owner.query(`INSERT INTO ingest.sync_run (job, source_id, status, source_version, finished_at) SELECT job, source_id, status, version, now() FROM ingest.source,
      (VALUES ('prices', 'failed', '2026-12-20'), ('prices', 'ok', '2026-12-22'), ('prices', 'ok', '2026-12-21'), ('cards', 'ok', '2026-12-01')) v (job, status, version) WHERE code = 'cardmarket'`));
  expect(done(await health.sources(mario, {})).data.pricesSince).toBe("2026-12-21");
});

/** The same rule as the query, in plain loops over the rows of one work and the good \`sets\` of its source. */
function worksOf(rows: Row[]) {
  const good = ({ status }: Row) => status === "ok" || status === "partial";
  return [...Map.groupBy(rows.filter(({ status }) => status !== "running"), ({ job, source, game }) => [job, source, game].join(" ")).values()].map((mine) => {
    const last = mine.at(-1)!;
    const ofSource = rows.filter(({ source }) => source === last.source);
    const checks = (after: Row, until?: Row) => ofSource.filter((row) => row.job === "sets" && good(row) && row.from < after.from && (!until || row.from >= until.from)).length;
    const atWork = ofSource.some(({ job, status }) => status === "running" && job !== "sets") ? 1 : 0;
    // back from the last failure while the trouble is the same
    let first = mine.findLastIndex(({ status }) => status === "failed");
    while (first > 0 && mine[first - 1]!.status === "failed" && checks(mine[first - 1]!, mine[first]) <= 1) first--;
    return { job: last.job, source: last.source, game: last.game, fails: last.status === "failed" && checks(last) - atWork <= 0, since: first < 0 ? null : moment(mine[first]!.from) };
  });
}

test("random logs are read as the same rule in plain loops", async () => {
  let x = 7;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const NAMES = ["sets scryfall", "sets scryfall", "cards scryfall", "cards scryfall", "migrations scryfall", "prices cardmarket magic", "prices cardmarket pokemon", "value"];
  for (let i = 0; i < 300; i++) {
    const rows = Array.from({ length: 2 + below(14) }, (_, n) => run(NAMES[below(NAMES.length)]!, 10 - n * 0.7, ["ok", "partial", "failed", "failed", "failed"][below(5)]));
    if (below(3) === 0) rows.push(run(NAMES[below(5)]!, 0.1, "running"));
    await log(rows);
    const { rows: found } = await sql<{ source: string; job: string; game: string; fails: boolean | null; since: Date | null }>`
      WITH ${work} SELECT w.job, s.code AS source, w.game, w.fails, w.since FROM work w LEFT JOIN ingest.source s USING (source_id)`.execute(db);
    const byName = (a: { job: string; game: string | null }, b: { job: string; game: string | null }) => `${a.job} ${a.game}`.localeCompare(`${b.job} ${b.game}`);
    expect(found.map((row) => ({ ...row, fails: row.fails ?? false, since: row.since?.toISOString() ?? null })).sort(byName), JSON.stringify(rows)).toEqual(worksOf(rows).sort(byName));
  }
});
