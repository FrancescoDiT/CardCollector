// What the service has to do, one case for each line of the rule (WU-54, step 4). The days are of Rome, as on the server.
import { afterEach, expect, test } from "vitest";
import { due, startOfDay, WORK, type Facts, type Name, type Run } from "@/jobs/due.ts";

process.env.TZ = "Europe/Rome";
afterEach(() => void delete process.env.DAILY_TIME);

const HOUR = 3_600_000;
/** Midday of Friday 25 December 2026. The moments of the tests are in hours before it: 5.5 is 06:30. */
const NOON = new Date(2026, 11, 25, 12);
const ago = (hours: number) => new Date(NOON.getTime() - hours * HOUR);

/** A row of the log, as in `node jobs.js run`: "prices cardmarket 2026-12-24/magic". It started that many hours ago, and took a minute. */
function run(name: string, hoursAgo: number, good = true, took = 1 / 60): Run {
  const [job, source = null, file = null] = name.split(" ") as [string, string?, string?];
  return { job, source, file, good, startedAt: ago(hoursAgo), finishedAt: ago(hoursAgo - took) };
}
const failed = (name: string, hoursAgo: number, took?: number) => run(name, hoursAgo, false, took);

/** The first imports, long ago. */
const IMPORTED = ["ygoprodeck", "tcgdex", "scryfall", "yugipedia"].flatMap((source) => [run(`sets ${source}`, 5000), run(`cards ${source}`, 4999)]).concat(run("sets mtgjson", 5000));
/** A normal morning. */
const DONE = [
  ...["ygoprodeck", "tcgdex", "scryfall", "mtgjson", "yugipedia"].map((source) => run(`sets ${source}`, 5.4)), run("cards yugipedia", 5.3), run("rates ecb", 5.2),
  ...["magic", "pokemon", "yugioh"].map((game) => run(`prices cardmarket 2026-12-25/${game}`, 5.1)), run("value", 5), run("alerts", 4.9), run("notices", 4.8), run("cleanup", 4.7),
];
const FILES = ["2026-12-25/magic", "2026-12-25/pokemon", "2026-12-25/yugioh"];

const facts = (runs: Run[], rest: Partial<Facts> = {}): Facts =>
  ({ now: NOON, databaseSince: ago(1000), runs, files: FILES, linked: ["yugioh", "pokemon", "magic"], pastDays: false, ...rest });
/** The parts that are due, and for the prices their files. */
const all = (runs: Run[], rest?: Partial<Facts>, byItself?: boolean) => WORK.filter((name) => due(name, facts(runs, rest), byItself));
const files = (runs: Run[], rest?: Partial<Facts>, byItself?: boolean) => due("prices cardmarket", facts(runs, rest), byItself) ?? [];
/** The morning of today without a part. */
const without = (name: Name) => DONE.filter(({ job, source }) => name !== (source ? `${job} ${source}` : job));

test("after a normal morning nothing is due", () => {
  expect(all([...IMPORTED, ...DONE])).toEqual([]);
  expect(all([...IMPORTED, ...DONE], {}, false)).toEqual([]);
});

test("a day starts at 06:30, and a missed one is done as soon as the program is there", () => {
  const daily: Name[] = ["sets ygoprodeck", "sets tcgdex", "sets scryfall", "rates ecb", "value", "alerts", "notices", "cleanup"];
  for (const name of daily) {
    expect(due(name, facts([...IMPORTED, run(name, 5.5)])), name).toBeNull();
    expect(due(name, facts([...IMPORTED, run(name, 5.51)])), name).toEqual([]);
    expect(due(name, facts([...IMPORTED, run(name, 72)])), name).toEqual([]);
  }
  // before 06:30 it is still the day before
  const early = { now: new Date(2026, 11, 25, 6, 29) };
  expect(due("cleanup", facts([run("cleanup", 29.5)], early))).toBeNull();
  expect(due("cleanup", facts([run("cleanup", 29.51)], early))).toEqual([]);
  process.env.DAILY_TIME = "12:00";
  expect(due("cleanup", facts([run("cleanup", 0.01)]))).toEqual([]);
});

test("the weekly ones count seven days, and not seven times 24 hours", () => {
  for (const name of ["sets mtgjson", "cards yugipedia"] as const) {
    const last = (days: number, minutes = 0) => [run(name, days * 24 + 5.5 - minutes / 60)];
    expect(due(name, facts(last(6))), name).toBeNull();
    expect(due(name, facts(last(7, 30))), name).toEqual([]); // it was started at 07:00 a week ago
    expect(due(name, facts(last(7, 30), { now: new Date(2026, 11, 25, 6, 29) })), name).toBeNull();
  }
});

test("a day has its length also when the hour changes", () => {
  expect(startOfDay(new Date(2026, 2, 29, 12))).toEqual(new Date(2026, 2, 29, 6, 30));
  expect(startOfDay(new Date(2026, 2, 30, 6, 29), 6)).toEqual(new Date(2026, 2, 23, 6, 30));
  expect(startOfDay(new Date(2026, 9, 26, 7), 6)).toEqual(new Date(2026, 9, 20, 6, 30));
});

test("what failed is tried again an hour after its end, and at once for a person who asks", () => {
  for (const name of ["sets scryfall", "rates ecb", "value", "cleanup"] as const) {
    const runs = (hoursAgo: number, took?: number) => [...IMPORTED, ...without(name), failed(name, hoursAgo, took)];
    expect(due(name, facts(runs(0.5))), name).toBeNull();
    expect(due(name, facts(runs(0.5)), false), name).toEqual([]);
    expect(due(name, facts(runs(1.1))), name).toEqual([]);
    expect(due(name, facts(runs(2.5, 2))), name).toBeNull(); // an import of two hours, which failed half an hour ago
  }
});

test("a part is tried again also when only one of its rows failed, unless a later reading of the sets did not need it", () => {
  const morning = [...IMPORTED, ...DONE];
  expect(all([...morning, failed("cards tcgdex", 5.3)])).toEqual(["sets tcgdex"]);
  expect(all([...morning, failed("cards tcgdex", 5.3), run("cards tcgdex", 3)])).toEqual([]);
  expect(all([...morning, failed("migrations scryfall", 5.3), run("cards scryfall", 5.2)])).toEqual(["sets scryfall"]);
  expect(all([...morning, failed("cards yugipedia", 5.2)])).toEqual(["cards yugipedia"]);
  expect(all([...morning, failed("cards tcgdex", 29)])).toEqual([]); // yesterday, and the good sets of today came after
  expect(all([...morning, failed("sets tcgdex", 5.45)])).toEqual([]); // the source answered later
  expect(all([...morning, failed("cards cardmarket", 1.5), failed("cards ygojson", 1.5)])).toEqual([]); // what only a person starts
});

test("the first import of each catalogue is started by hand, and turns its part on when it has ended well", () => {
  const always: Name[] = ["rates ecb", "value", "alerts", "notices", "cleanup"];
  expect(all([])).toEqual(always);
  expect(all([], {}, false)).toEqual(always);
  expect(all([run("sets tcgdex", 30), failed("cards tcgdex", 29.9)])).toEqual(always); // one that failed is not tried again
  expect(all([run("sets tcgdex", 30), run("cards tcgdex", 29.9)])).toEqual(["sets tcgdex", "rates ecb", "prices cardmarket", ...always.slice(1)]);
  expect(all([run("sets yugipedia", 200)])).toEqual(always);
});

test("value, alerts and notices are due again after what they read", () => {
  const morning = [...IMPORTED, ...DONE];
  expect(all([...morning, run("prices cardmarket 2026-12-24/magic", 1)])).toEqual(["value", "alerts"]);
  expect(all([...morning, run("rates ecb", 1)])).toEqual(["value"]);
  expect(all([...morning, run("sets scryfall", 1)])).toEqual(["notices"]);
  expect(all([...morning, failed("prices cardmarket 2026-12-24/magic", 1)])).toEqual([]);
  expect(all([...morning, run("sets scryfall", 6, true, 1.5)])).toEqual(["notices"]); // it ended after the notices had started
  // a day of the past, but not while the last try waits its hour
  expect(all(morning, { pastDays: true })).toEqual(["value"]);
  expect(all([...morning, failed("value", 0.5)], { pastDays: true })).toEqual([]);
});

test("a file of the prices is due until it has a good row, from the oldest, and each one waits its own hour", () => {
  const morning = [...IMPORTED, ...DONE];
  const more = { files: ["2026-12-23/magic", "2026-12-24/magic", ...FILES] };
  expect(files(morning, more)).toEqual(["2026-12-23/magic", "2026-12-24/magic"]);
  const one = [...morning, failed("prices cardmarket 2026-12-23/magic", 0.5)];
  expect(files(one, more)).toEqual(["2026-12-24/magic"]);
  expect(files(one, more, false)).toEqual(["2026-12-23/magic", "2026-12-24/magic"]);
  expect(files([...morning, failed("prices cardmarket 2026-12-23/magic", 1.1)], more)).toEqual(["2026-12-23/magic", "2026-12-24/magic"]);
  // loaded again by hand, without success: the prices of before are there
  expect(files([...morning, failed("prices cardmarket 2026-12-25/magic", 2)])).toEqual([]);
});

test("a broken file is left out when a later one of its game has been good for three days, but not when all of them fail", () => {
  const broken = failed("prices cardmarket 2026-12-20/magic", 2);
  const week = { files: ["2026-12-20/magic", "2026-12-21/magic", "2026-12-21/pokemon"] };
  const later = (hours: number, game = "magic") => run(`prices cardmarket 2026-12-21/${game}`, hours, true, 0);
  expect(files([...IMPORTED, broken, later(71)], week)).toEqual(["2026-12-20/magic", "2026-12-21/pokemon"]);
  expect(files([...IMPORTED, broken, later(73)], week)).toEqual(["2026-12-21/pokemon"]);
  expect(files([...IMPORTED, broken, later(73)], week, false)).toEqual(["2026-12-21/pokemon"]);
  expect(files([...IMPORTED, broken, later(73, "pokemon")], week)).toEqual(["2026-12-20/magic", "2026-12-21/magic"]);
  expect(files([...IMPORTED, later(73)], week)).toEqual(["2026-12-20/magic", "2026-12-21/pokemon"]); // it arrived late, and was never tried
  const days = Array.from({ length: 7 }, (_, i) => `2026-12-${19 + i}/magic`);
  expect(files([...IMPORTED, ...days.map((file, i) => failed(`prices cardmarket ${file}`, (6 - i) * 24 + 2))], { files: days })).toEqual(days);
});

test("the prices of a game wait for its cards and for its links", () => {
  const imported = (source: string) => IMPORTED.filter((one) => one.source === source);
  expect(files(imported("scryfall"))).toEqual(["2026-12-25/magic"]);
  expect(files(IMPORTED, { linked: ["pokemon", "magic"] })).toEqual(["2026-12-25/magic", "2026-12-25/pokemon"]);
  expect(files([run("sets tcgdex", 9), failed("cards tcgdex", 8)])).toEqual([]);
});

test("nothing starts by itself around the nightly dump, nor just after a restart", () => {
  const at = (hours: number, minutes: number) => ({ now: new Date(2026, 11, 26, hours, minutes) });
  const daily = ["rates ecb", "value", "alerts", "notices", "cleanup"];
  expect([at(3, 44), at(3, 45), at(4, 29), at(4, 30)].map((now) => all([], now).length)).toEqual([5, 0, 0, 5]);
  expect(all([], { databaseSince: ago(4.9 / 60) })).toEqual([]);
  expect(all([], { databaseSince: ago(5 / 60) })).toEqual(daily);
  // a person can
  expect(all([], { ...at(4, 0), databaseSince: ago(0) }, false)).toEqual(daily);
});
