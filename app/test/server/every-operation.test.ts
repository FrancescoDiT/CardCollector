// Goes through the list of all the operations (src/server/all.ts), so what has to be true for each of them needs no test of its own. The most important
// thing is that nobody reaches what belongs to somebody else: the database does not know who is asking, and only the queries say it.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resultOf, type Operation } from "@/contracts/core.ts";
import { operations as all } from "@/server/all.ts";
import { undo } from "@/server/changes/changes.ts";
import type { Viewer } from "@/server/session.ts";
import { connect } from "../database/template.ts";
import { asOwner } from "./cards.ts";
import { nobodys, ownedIds, thingsOf, withId, type Sample } from "./every.ts";
import { anna, call, gone, mario, refused } from "./help.ts";
import { completePerson, expectBack, tablesOf } from "./tables.ts";

const operations: readonly { contract: Operation }[] = [...all, undo];
const folder = join(import.meta.dirname, "every");
const files = await Promise.all(readdirSync(folder).map((file) => import(/* @vite-ignore */ join(folder, file)) as Promise<{ default: [string, Sample][] }>));
const samples = new Map(files.flatMap((file) => file.default));
function sampleOf({ name }: Operation): Sample {
  const sample = samples.get(name);
  if (!sample) throw new Error(`${name} has no data in test/server/every`);
  return sample;
}

type Answer = { ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string; details: object } };
type Run = (...values: unknown[]) => Promise<Answer>;

let log = vi.spyOn(console, "log");
beforeEach(() => void (log = vi.spyOn(console, "log").mockImplementation(() => {})));
afterEach(() => log.mockRestore());

/** Calls an operation like next.ts. In the log there is one line, and nothing of the input. */
async function ask(operation: { contract: Operation }, viewer: Viewer, input: unknown): Promise<Answer> {
  const { kind, name, who, ...contract } = operation.contract;
  const guest = who === "guest";
  const values = {
    reading: guest ? [input] : [viewer, input],
    writing: [guest ? { sessionId: null, userAgent: null } : viewer, call(input), () => {}],
    file: [guest ? null : viewer, input, new Request("http://localhost/", "method" in contract && contract.method === "POST" ? { method: "POST", body: sampleOf(operation.contract).body?.() } : {})],
  }[kind];
  log.mockClear();
  const answer = await (operation as unknown as Run)(...values);
  const lines = log.mock.calls.map(([text]) => JSON.parse(text as string) as object);
  expect(lines, name).toHaveLength(1);
  const { slow: _, reference, error, stack, ...line } = lines[0] as Record<string, unknown>;
  expect(line).toEqual({ at: expect.any(String), operation: name, user: guest ? null : viewer.userId, ms: expect.any(Number), result: answer.ok ? "ok" : answer.error.code });
  if (line.result !== "unexpected") expect([reference, error, stack]).toEqual([undefined, undefined, undefined]);
  return answer;
}
const codeOf = (answer: Answer) => (answer.ok ? "ok" : answer.error.code);
/** The answer with the bytes of a file in the place of the file, to compare it. */
async function readable(answer: Answer): Promise<unknown> {
  if (!answer.ok || !(answer.data instanceof Response)) return answer;
  return { status: answer.data.status, headers: [...answer.data.headers], body: Buffer.from(await answer.data.arrayBuffer()).toString("base64") };
}

const inputsOf = async (contract: Operation, who: Viewer) => sampleOf(contract).inputs(await thingsOf(who));
/** A file that arrives can change what a person has, as a writing does. */
const changes = (contract: Operation) => contract.kind === "writing" || (contract.kind === "file" && contract.method === "POST");
/** Who asks. A change gets a new person each time, but the administrator is only one. */
const asker = (contract: Operation) => (changes(contract) && contract.who === "user" ? completePerson() : mario);

test("the data are of an operation that exists", () => {
  const names = operations.map(({ contract }) => contract.name);
  for (const name of samples.keys()) expect(names).toContain(name);
});

test("everybody has something in every table, or the tests below would find nothing", async () => {
  for (const who of [mario, anna, await completePerson()]) {
    for (const [table, rows] of Object.entries(await tablesOf(who))) expect(rows.length, `${table} of ${who.userId}`).toBeGreaterThan(0);
  }
});

describe.each(operations.map((operation) => [operation.contract.name, operation] as const))("%s", (_, operation) => {
  const { contract } = operation;
  const { kind, who } = contract;

  test("answers as its contract says, and touches nobody else", async () => {
    const { length } = await inputsOf(contract, mario);
    expect(length).toBeGreaterThan(0);
    for (let i = 0; i < length; i++) {
      const me = await asker(contract);
      const input = (await inputsOf(contract, me))[i];
      const before = [await tablesOf(me), await tablesOf(anna)] as const;
      const answer = await ask(operation, me, input);
      expect(answer).toMatchObject({ ok: true });
      if (answer.ok && answer.data instanceof Response) {
        expect(contract).toMatchObject({ output: null });
        await answer.data.body?.cancel(); // a file that is written while it is read stays open until somebody leaves it
      } else expect(resultOf(contract).safeParse(answer).error).toBeUndefined();
      if (who === "user") expect(await tablesOf(anna)).toEqual(before[1]);
      if (!changes(contract)) expect(await tablesOf(me)).toEqual(before[0]);
      else if (kind === "writing" && contract.undo) {
        const back = await undo(me, call({ changeId: (answer as { changeId: string }).changeId }));
        expect(back).toEqual({ ok: true, data: { notes: [] }, changeId: null });
        expectBack(await tablesOf(me), before[0]);
      }
    }
  });

  test("refuses a field that it does not know", async () => {
    const [input] = await inputsOf(contract, mario);
    expect(await ask(operation, mario, { ...(input as object), unknown: 1 })).toEqual(refused("invalidInput", { issues: [{ path: "", issue: "unrecognized_keys" }] }));
  });

  // One id at a time, and all the others are right: with all of them wrong together, a missing check on the second one would never be found.
  test.each(ownedIds(contract))("%s of somebody else is as one that nobody has", async (path, owned) => {
    const expected = sampleOf(contract).foreign?.[path] ?? "notFound";
    const hers = (await thingsOf(anna))[owned].at(-1)!;
    const answers = [];
    for (const id of [hers, nobodys(owned)]) {
      const me = await asker(contract);
      const input = (await inputsOf(contract, me)).map((one) => withId(one, path, id)).find((one) => one !== null);
      if (!input) throw new Error(`no input of ${contract.name} in test/server/every has ${path}`);
      const before = [await tablesOf(me), await tablesOf(anna)];
      const answer = await ask(operation, me, input);
      expect(codeOf(answer)).toBe(expected === "ignored" ? "ok" : expected);
      expect(await tablesOf(anna)).toEqual(before[1]);
      if (!answer.ok) expect(await tablesOf(me)).toEqual(before[0]);
      answers.push(await readable(answer));
    }
    if (kind !== "writing" || expected !== "ignored") expect(answers[0]).toEqual(answers[1]);
  });

  test.runIf(who === "administrator")("does not exist for who is not the administrator", async () => {
    for (const input of await inputsOf(contract, mario)) expect(await ask(operation, anna, input)).toEqual(refused("notFound"));
  });

  test.runIf(who === "user" && kind === "writing")("does nothing for a deleted account", async () => {
    for (const input of await inputsOf(contract, gone)) expect(await ask(operation, gone, input)).toEqual(refused("signedOut"));
  });
});

/** They say something about the other accounts, on purpose. */
const ABOUT_OTHERS = ["notices.list", "notices.unread"];

test("nothing changes for a person when all the others are erased", async () => {
  const readings = operations.filter(({ contract }) => !changes(contract) && contract.who === "user" && !ABOUT_OTHERS.includes(contract.name));
  const answers = async () => {
    const every: [string, unknown][] = [];
    for (const operation of readings) for (const input of await inputsOf(operation.contract, mario)) every.push([operation.contract.name, await readable(await ask(operation, mario, input))]);
    return every;
  };
  const before = await answers();
  await asOwner(async (owner) => {
    await owner.query("UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE NOT is_admin AND deleted_at IS NULL"); // rule open_account_ck
    await owner.query("DELETE FROM portfolio.app_user WHERE NOT is_admin");
  });
  expect(await answers()).toEqual(before);
});

/** It says what the check of the session has read, and asks the database nothing. */
const WITHOUT_QUERIES = ["settings.frame"];

test("without the database every operation still answers, and says nothing about the reason", async () => {
  const inputs = await Promise.all(operations.map(async ({ contract }) => (await inputsOf(contract, mario))[0]));
  const name = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  const server = await connect();
  await server.query(`ALTER DATABASE ${name} ALLOW_CONNECTIONS false`);
  await server.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1", [name]).finally(() => server.end());
  await new Promise((later) => setTimeout(later, 100)); // the pool learns that its connections have ended
  for (const [i, operation] of operations.entries()) {
    if (WITHOUT_QUERIES.includes(operation.contract.name)) continue;
    expect(await ask(operation, mario, inputs[i])).toEqual(refused("unexpected", { reference: expect.any(String) }));
  }
});
