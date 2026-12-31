// What every browser test has: the app on a copy of the test database, which goes away at the end, so a test can change what it wants.
import { AxeBuilder } from "@axe-core/playwright";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PASSWORD } from "../database/people.ts";
import { addressOf, connect, copyOf } from "../database/template.ts";
import { openLine, type Line } from "./line.ts";

export { expect, PASSWORD };

/** What the tests type as a new password, and as a wrong one. None of them can be in the log, in an address or in what the browser keeps. */
export const [NEW, WRONG] = ["seven blue dragons", "not the right one"];
const SECRETS = [PASSWORD, NEW, WRONG];

/**
 * A number of the documentation (RFC 5737), that the browser is told to find on this computer. The app is opened as at home, on plain http and a number,
 * where a browser takes away what works only with HTTPS. On `localhost` and on 127.0.0.1 it does not.
 */
const NUMBER = "192.0.2.10";
/** A name that is not in `APP_ORIGIN`. */
export const NAME = "cards.example.com";
export const FOUND_HERE = `--host-resolver-rules=MAP ${NUMBER} 127.0.0.1,MAP ${NAME} 127.0.0.1`;

export type App = {
  url: string;
  line: Line;
  /** What the app has written so far. */
  log: () => string;
  /** The number of a Server Action in this build, for a request that is written by hand. */
  action: (name: string) => string;
  /** The rows of a query, as the owner of the database: `sql<{ n: number }>("SELECT …", [name])`. */
  sql: <Row extends object = Record<string, never>>(text: string, values?: unknown[]) => Promise<Row[]>;
};

async function freePort() {
  const server = createServer();
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

async function withApp(work: (app: App) => Promise<void>) {
  const { template, run, server } = JSON.parse(process.env.BROWSER_TESTS!) as { template: string; run: number; server: string };
  const { node: actions } = JSON.parse(await readFile(join(server, ".next/server/server-reference-manifest.json"), "utf8")) as { node: Record<string, { exportedName: string }> };
  const database = await copyOf({ template, run });
  const files = await mkdtemp(join(tmpdir(), "cardcollector-data-"));
  for (const folder of ["images", "photos", "photos/small", "prices"]) await mkdir(join(files, folder));
  const port = await freePort();
  let log = "";
  const app = spawn(process.execPath, ["server.js"], {
    cwd: server,
    env: {
      PATH: process.env.PATH, NODE_ENV: "production", TZ: "Europe/Rome",
      HOSTNAME: "127.0.0.1", PORT: String(port), DATABASE_URL: addressOf(database.name, "app"), DATA_DIR: files,
      NODE_USE_ENV_PROXY: "1", HTTP_PROXY: "http://127.0.0.1:9", HTTPS_PROXY: "http://127.0.0.1:9", // nobody answers there, so no test asks the sources for a picture
    },
  });
  const ended = new Promise((done) => app.once("exit", done));
  for (const stream of [app.stdout, app.stderr]) stream.on("data", (text: Buffer) => { log += text; });
  const owner = await connect(addressOf(database.name, "owner"));
  const line = await openLine(port);
  try {
    await expect.poll(() => fetch(`http://127.0.0.1:${port}/api/health`).then(({ status }) => status, () => 0), { message: "the app does not start", timeout: 20_000 }).toBe(200).catch((error) => { throw new Error(`${error}\n${log}`); });
    await work({
      url: `http://${NUMBER}:${line.port}`,
      line,
      log: () => log,
      action: (name) => Object.keys(actions).find((id) => actions[id]!.exportedName === name)!,
      sql: async (text, values) => (await owner.query(text, values)).rows,
    });
  } finally {
    await line.close();
    await owner.end();
    app.kill();
    await ended;
    await database.drop();
    await rm(files, { recursive: true, force: true });
  }
}

/** What the browser keeps by itself, for every address of the app that is open. */
const keptBy = async (page: Page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie])).catch(() => "");

export const test = base.extend<{ app: App; noSecrets: void }>({
  app: async ({}, run) => withApp(run),
  baseURL: async ({ app }, run) => run(app.url),
  /** After every test: no password in the log, in an address or in what the browser keeps. */
  noSecrets: [
    async ({ app, context }, run) => {
      const addresses: string[] = [];
      context.on("request", (request) => addresses.push(decodeURIComponent(request.url().replaceAll("+", " "))));
      await run();
      const kept = await Promise.all(context.pages().map(keptBy));
      for (const secret of SECRETS) {
        expect(app.log(), "a password in the log").not.toContain(secret);
        expect(addresses.join("\n"), "a password in an address").not.toContain(secret);
        expect(kept.join("\n"), "a password in the browser").not.toContain(secret);
      }
    },
    { auto: true },
  ],
});

/** Signs in without the login: the two people of the database have a session, whose token is their name (test/database/people.ts). */
export const signedIn = (context: BrowserContext, app: App, name: "mario" | "anna") => context.addCookies([{ name: "cardcollector-session", value: name, url: app.url }]);

/** Signs in as a person does, on the login that is open. */
export async function enter(page: Page, name: string, password: string) {
  await page.getByLabel("User name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** A request that no button of the page sends, from the browser of the person, with its cookie. `at` is a page that has the action. */
export const byHand = (page: Page, app: App, name: string, at: string, input: object) =>
  page.evaluate(
    async ([id, address, body]) => {
      const answer = await fetch(address!, { method: "POST", headers: { "next-action": id!, "content-type": "text/plain;charset=UTF-8" }, body });
      const lines = (await answer.text()).split("\n").map((line) => line.replace(/^\w+:/, ""));
      return lines.filter((line) => line.startsWith('{"ok":')).map((line) => JSON.parse(line) as { ok: boolean; error?: { code: string } })[0];
    },
    [app.action(name), at, JSON.stringify([{ changeId: randomUUID(), input }, null])],
  );

/** The mistakes that keep somebody out: serious and critical. */
export async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const mistakes = violations.filter(({ impact }) => impact === "serious" || impact === "critical");
  expect(mistakes.flatMap(({ id, nodes }) => nodes.map(({ html, any }) => `${id}: ${any[0]?.message} ${html}`))).toEqual([]);
}
