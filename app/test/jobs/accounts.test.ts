// The two commands for an account, as they run in the container of the app: with its role, and with the answers from outside.
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import * as accounts from "@/server/accounts/accounts.ts";
import { sessionIdOf } from "@/server/accounts/sessions.ts";
import { db, sql } from "@/server/db.ts";
import { viewerOf } from "@/server/session.ts";
import { PASSWORD } from "../database/people.ts";
import { anna, call, refused } from "../server/help.ts";

// The role of the jobs cannot read a password. Before the imports, because db.ts reads the address when it is loaded.
const JOBS = vi.hoisted(() => {
  const { DATABASE_URL, APP_DB_PASSWORD } = process.env;
  const address = new URL(DATABASE_URL!);
  Object.assign(address, { username: "cardcollector_app", password: APP_DB_PASSWORD || "testonly" });
  process.env.DATABASE_URL = address.href;
  return DATABASE_URL!;
});

const app = join(import.meta.dirname, "../..");
let folder = "";
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  folder = await mkdtemp(join(tmpdir(), "accounts-"));
  const { scripts } = JSON.parse(await readFile(join(app, "package.json"), "utf8")) as { scripts: Record<string, string> };
  const command = scripts["build:jobs"]!.replace("--outfile=jobs.js", `--outfile=${join(folder, "jobs.js")}`);
  await promisify(execFile)("sh", ["-c", command], { cwd: app, env: { ...process.env, PATH: `${app}/node_modules/.bin:${process.env.PATH}` } });
});
afterAll(() => rm(folder, { recursive: true }));

async function run(command: string, answers: string[], address = process.env.DATABASE_URL!) {
  const child = spawn(process.execPath, ["jobs.js", command], { cwd: folder, env: { PATH: process.env.PATH, DATABASE_URL: address, DATA_DIR: folder } as unknown as NodeJS.ProcessEnv });
  let out = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => (out += part));
  child.stdin.end(answers.map((answer) => `${answer}\n`).join(""));
  const [code] = (await once(child, "close")) as [number | null];
  return { code, out };
}
const signIn = (name: string, password: string) => accounts.signIn({ sessionId: null, userAgent: null }, call({ name, password }), () => {});
const block = (name: string, tries: number) =>
  sql`UPDATE auth.credential c SET failed_attempts = ${tries}, blocked_until = now() + interval '1 hour' FROM portfolio.app_user u WHERE u.user_id = c.user_id AND username = ${name}`.execute(db);

const NEXT = "a binder with nine pockets";

test("after a hundred wrong passwords `unblock` lets the person in with the old one, and the open sessions stay", async () => {
  await block("anna", 100);
  expect(await signIn("anna", PASSWORD)).toEqual(refused("wrongCredentials"));
  expect(await run("unblock", ["ANNA"])).toEqual({ code: 0, out: "User name: anna can sign in again with the same password.\n" });
  expect(await viewerOf(sessionIdOf("anna"))).toMatchObject({ userId: anna.userId });
  expect(await signIn("anna", PASSWORD)).toMatchObject({ ok: true });
  expect(await run("unblock", ["anna"])).toMatchObject({ code: 1, out: expect.stringContaining("anna does not have to wait. Nothing has changed.") });
});

test("`password` gives a new one, takes the block away and ends every session", async () => {
  await block("anna", 100);
  const { code, out } = await run("password", [" anna ", NEXT, NEXT]);
  expect([code, out]).toEqual([0, expect.stringContaining("anna signs in with the new password. Every browser is signed out.")]);
  expect(out).not.toContain(NEXT);
  expect((await sql`SELECT 1 FROM auth.session WHERE user_id = ${anna.userId}`.execute(db)).rows).toEqual([]);
  expect(await signIn("anna", PASSWORD)).toEqual(refused("wrongCredentials"));
  expect(await signIn("anna", NEXT)).toMatchObject({ ok: true });
});

test("nothing changes for a name that nobody has, a closed account, and a password that is not good", async () => {
  const saved = async () => (await sql`SELECT * FROM auth.credential ORDER BY user_id`.execute(db)).rows;
  const before = await saved();
  const cases: [string, string[], string][] = [
    ["password", ["nobody.here"], "No open account"], ["password", ["gone", NEXT, NEXT], "No open account"], ["unblock", ["gone"], "No open account"], ["unblock", [], "No open account"],
    ["password", ["anna", "fourteen chars"], "15 characters or more"], ["password", ["anna", "x y".repeat(43)], "128 characters at most"], ["password", ["anna", "Anna Anna Anna Anna"], "only of the user name"],
    ["password", ["anna", "qwertyuiopasdfghjkl"], "Too many people"], ["password", ["anna", NEXT, `${NEXT}!`], "not the same"], ["password", ["anna", NEXT], "not the same"], ["password", ["anna"], "15 characters"],
  ];
  for (const [command, answers, reason] of cases) expect(await run(command, answers), `${command} ${answers}`).toEqual({ code: 1, out: expect.stringMatching(new RegExp(`${reason}.* Nothing has changed\\.\n$`)) });
  // In the container of the jobs, whose role has no right.
  expect(await run("password", ["anna", NEXT, NEXT], JOBS)).toMatchObject({ code: 1, out: expect.stringContaining("permission denied") });
  expect(await saved()).toEqual(before);
});
