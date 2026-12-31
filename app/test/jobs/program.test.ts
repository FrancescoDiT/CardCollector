// The program as it runs on the server: one file, in a folder without `node_modules`, started and stopped from outside.
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { db, sql } from "@/server/db.ts";
import { asOwner } from "../server/cards.ts";

const app = join(import.meta.dirname, "../..");
/** It answers after the milliseconds that are in the address, and any other address does not exist. */
const slow = createServer((request, response) => {
  const wait = Number(request.url!.slice(1));
  if (Number.isNaN(wait)) response.writeHead(404).end();
  else setTimeout(() => response.end("7"), wait);
});
let folder = "";
let source = "";

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "jobs-"));
  const { scripts } = JSON.parse(await readFile(join(app, "package.json"), "utf8")) as { scripts: Record<string, string> };
  // The same command as in the build, for the real program and for the one with parts to try.
  for (const [from, to] of [["src/jobs/main.ts", "jobs.js"], ["test/jobs/trial.ts", "trial.js"]] as const) {
    const command = scripts["build:jobs"]!.replace("src/jobs/main.ts", from).replace("--outfile=jobs.js", `--outfile=${join(folder, to)}`);
    await promisify(execFile)("sh", ["-c", command], { cwd: app, env: { ...process.env, PATH: `${app}/node_modules/.bin:${process.env.PATH}` } });
  }
  slow.listen(0, "127.0.0.1");
  await once(slow, "listening");
  source = `http://127.0.0.1:${(slow.address() as AddressInfo).port}`;
});
afterAll(async () => {
  slow.closeAllConnections();
  slow.close();
  await rm(folder, { recursive: true });
});
afterEach(() => sql`DELETE FROM ingest.sync_run`.execute(db));

function start(file: string, words: string[], env: Record<string, string> = {}) {
  const child = spawn(process.execPath, [file, ...words], { cwd: folder, env: { PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, DATA_DIR: folder, ...env } as unknown as NodeJS.ProcessEnv });
  let out = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => (out += part));
  return { child, ended: once(child, "close").then(([code]) => ({ code: code as number | null, out })) };
}
const rows = async () => (await sql<{ job: string; status: string; error: string | null; stats: object }>`SELECT job, status, error, stats FROM ingest.sync_run ORDER BY sync_run_id`.execute(db)).rows;
async function isRunning(job: string) {
  while (!(await rows()).some((row) => row.job === job && row.status === "running")) await new Promise((later) => setTimeout(later, 20));
}

test("a wrong command says what there is", async () => {
  for (const file of ["jobs.js", "trial.js"]) {
    expect(await start(file, []).ended).toMatchObject({ code: 2, out: expect.stringContaining("Unknown command: none. There are: schedule, now, run, import") });
    expect(await start(file, ["run", "toString"]).ended).toMatchObject({ code: 2, out: expect.stringContaining("Unknown part: toString") });
    expect(await start(file, ["import", "nothing"]).ended).toMatchObject({ code: 2, out: expect.stringContaining("Unknown import: nothing") });
    expect(await start(file, ["now"], { DATA_DIR: "" }).ended).toEqual({ code: 2, out: "Missing in the environment: DATA_DIR\n" });
  }
});

test("a part that is asked for, and a second program that finds the first one at work", async () => {
  const first = start("trial.js", ["run", "sets", "scryfall", `${source}/1500`]);
  await isRunning("sets");
  expect(await start("trial.js", ["run", "sets", "scryfall", `${source}/0`]).ended).toEqual({ code: 3, out: "Another program is working\n" });
  const { code, out } = await first.ended;
  expect([code, JSON.parse(out)]).toEqual([0, { at: expect.any(String), job: "sets", source: "scryfall", ms: expect.any(Number), result: "ok", stats: { sets: 7 } }]);
  expect(await rows()).toEqual([{ job: "sets", status: "ok", error: null, stats: { sets: 7 } }]);
});

test("a program that is killed in the middle of a statement leaves nothing running after the next one", async () => {
  const { child, ended } = start("trial.js", ["run", "value", "60"]);
  await isRunning("value");
  child.kill("SIGKILL");
  await ended;
  await new Promise((later) => setTimeout(later, 2000)); // PostgreSQL looks once in a second whether somebody is still there
  expect(await start("trial.js", ["run", "sets", "scryfall", `${source}/0`]).ended).toMatchObject({ code: 0 });
  expect(await rows()).toMatchObject([{ job: "value", status: "failed", error: "stopped before the end" }, { job: "sets", status: "ok" }]);
});

test("a stop closes the row, and an error is in the number of the end", async () => {
  const { child, ended } = start("trial.js", ["run", "sets", "scryfall", `${source}/60000`]);
  await isRunning("sets");
  child.kill("SIGTERM");
  expect(await ended).toMatchObject({ code: 1 });
  expect(await start("trial.js", ["run", "sets", "scryfall", `${source}/nothing`]).ended).toMatchObject({ code: 1 });
  expect(await rows()).toMatchObject([{ status: "failed", error: "stopped before the end" }, { status: "failed", error: `${source}/nothing: answered 404` }]);
});

test("what is due, with a source that never answers: the others work, and the end says that something failed", async () => {
  const silent = { SILENT: `${source}/60000` };
  expect(await start("trial.js", ["now"], silent).ended).toMatchObject({ code: 1 });
  expect(await rows()).toMatchObject([{ job: "rates", status: "failed", error: `${source}/60000: nothing for 0.2 seconds` }, { job: "value", status: "ok" }]); // the first import of Magic was never made
  expect(await start("trial.js", ["now"], { SILENT: `${source}/0` }).ended).toMatchObject({ code: 0 });
  expect((await rows()).map(({ job }) => job)).toEqual(["rates", "value", "rates", "value"]);
});

test("the service goes on with the database off, and ends well as soon as it is stopped", async () => {
  const { child, ended } = start("trial.js", ["schedule"], { DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" });
  await once(child.stdout, "data");
  await new Promise((later) => setTimeout(later, 200));
  expect(child.exitCode).toBeNull();
  const asked = performance.now();
  child.kill("SIGTERM");
  const { code, out } = await ended;
  expect([code, JSON.parse(out)]).toEqual([0, { at: expect.any(String), command: "schedule", result: "failed", error: expect.stringContaining("ECONNREFUSED") }]);
  expect(performance.now() - asked).toBeLessThan(1000);
});

test("the state says when each part worked, and ends with 1 when one does not", async () => {
  await mkdir(join(folder, "photos"), { recursive: true });
  const status = () => start("trial.js", ["status"]).ended;
  const fresh = await status();
  expect(fresh.code).toBe(1);
  expect(fresh.out).toMatch(/^sets scryfall +never, not turned on\nrates ecb +never\nvalue +never\nfree space +\d+%\n/);
  expect(fresh.out).toMatch(/PROBLEM {2}rates ecb has never run\nPROBLEM {2}value has never run\n$/);
  await start("trial.js", ["now"], { SILENT: `${source}/0` }).ended;
  await asOwner((owner) => owner.query("INSERT INTO ingest.sync_run (job, status, started_at, finished_at) SELECT 'backup', 'failed', now() - interval '9 days', now() - interval '9 days'")); // it says so by itself
  const good = await status();
  expect(good.out).toMatch(/^value +20\d\d-\d\d-\d\d \d\d:\d\d:\d\d$/m);
  expect(good.out.replace(/^PROBLEM {2}disk\n/m, "")).not.toContain("PROBLEM"); // this computer can have a full disk
  await asOwner((owner) => owner.query("UPDATE ingest.sync_run SET status = 'failed', started_at = now() - interval '73 hours' WHERE job = 'rates'"));
  const bad = await status();
  expect([bad.code, bad.out]).toEqual([1, expect.stringMatching(/PROBLEM {2}rates\n/)]);
  await rm(join(folder, "photos"), { recursive: true });
  expect((await status()).out).toMatch(/^free space +the folder of the photos cannot be read\n(PROBLEM.*\n)*PROBLEM {2}disk\n$/m);
});

test("with the database off there is one line in the log", async () => {
  const { code, out } = await start("trial.js", ["run", "value"], { DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" }).ended;
  expect([code, JSON.parse(out)]).toEqual([1, { at: expect.any(String), command: "run", result: "failed", error: expect.stringContaining("ECONNREFUSED") }]);
});
