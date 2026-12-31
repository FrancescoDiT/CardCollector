// What all the operations have in common, tried with operations that exist only here.
import { expect, test, vi } from "vitest";
import { z } from "zod";
import { fileRoute, reading, writing } from "@/contracts/core.ts";
import { fileTooLarge, nameTaken, notFound } from "@/contracts/errors.ts";
import { attempt, db, sql } from "@/server/db.ts";
import { freeName } from "@/server/names.ts";
import { defineFile, defineGuestFile, defineGuestReading, defineGuestWriting, defineReading, defineUndo, defineWriting } from "@/server/operation.ts";
import { anna, call, gone, mario, refused } from "./help.ts";

const empty = z.strictObject({});
const plain = { input: empty, output: empty };

test("unknown field, wrong value, deleted account, administrator", async () => {
  const read = defineReading(reading({ ...plain, name: "trial.read", input: z.strictObject({ page: z.int().min(1) }) }), async () => ({}));
  expect(await read(mario, { page: 0 })).toEqual(refused("invalidInput", { issues: [{ path: "page", issue: "too_small" }] }));
  expect(await read(mario, { page: 1, userId: "2" } as never)).toMatchObject({ error: { code: "invalidInput" } });
  const write = defineWriting(writing({ ...plain, name: "trial.write" }), async () => ({ data: {} }));
  expect(await write(gone, call({}))).toEqual(refused("signedOut"));
  expect(await write(mario, { input: {} } as never)).toMatchObject({ error: { code: "invalidInput" } });
  const panel = defineReading(reading({ ...plain, name: "trial.panel", who: "administrator" }), async () => ({}));
  expect(await panel(mario, {})).toMatchObject({ ok: true });
  expect(await panel(anna, {})).toEqual(refused("notFound"));
});

test("a transaction stopped by PostgreSQL starts again, three times at most", async () => {
  let tries = 0;
  const stopped = (times: number) =>
    defineWriting(writing({ ...plain, name: "trial.stopped" }), async ({ trx }) => {
      if (++tries <= times) await sql`DO $$ BEGIN RAISE EXCEPTION 'stopped' USING ERRCODE = '40P01'; END $$`.execute(trx);
      return { data: {} };
    });
  expect(await stopped(2)(mario, call({}))).toMatchObject({ ok: true });
  expect(tries).toBe(3);
  tries = 0;
  expect(await stopped(9)(mario, call({}))).toEqual(refused("busy"));
  expect(tries).toBe(4);
});

test("who waits too long for another change is told that the server is busy", async () => {
  const slow = defineWriting(writing({ ...plain, name: "trial.slow" }), async ({ trx }) => {
    await sql`SET LOCAL lock_timeout = '50ms'`.execute(trx);
    await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = 2 FOR UPDATE`.execute(trx);
    return { data: {} };
  });
  await db.transaction().execute(async (trx) => {
    await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = 2 FOR UPDATE`.execute(trx);
    expect(await slow(mario, call({}))).toEqual(refused("busy"));
  });
});

test("the text of an unexpected error stays in the log", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const broken = defineReading(reading({ ...plain, name: "trial.broken" }), async () => {
    throw new Error("a secret of the server");
  });
  const answer = await broken(mario, {});
  const written = log.mock.calls.map(([text]) => JSON.parse(text as string));
  log.mockRestore();
  expect(JSON.stringify(answer)).not.toContain("secret");
  expect(written).toMatchObject([{ operation: "trial.broken", user: "1", result: "unexpected", error: "Error: a secret of the server" }]);
  expect(answer).toEqual(refused("unexpected", { reference: written[0].reference }));
});

test("a rule of the database becomes a refusal, and its details are read after the transaction", async () => {
  const contract = writing({ ...plain, name: "trial.rule", errors: { nameTaken } });
  const twice = (explained: boolean) =>
    defineWriting(contract, async ({ trx }) => {
      for (const _ of [1, 2]) await sql`INSERT INTO portfolio.place (user_id, name, kind) VALUES (2, 'common twice', 'box')`.execute(trx);
      return { data: {} };
    }, explained ? { explain: { place_user_id_name_key: async ({ refuse }) => { await sql`SELECT 1`.execute(db); refuse("nameTaken"); } } } : {});
  expect(await twice(true)(anna, call({}))).toEqual(refused("nameTaken"));
  expect(await twice(false)(anna, call({}))).toMatchObject({ error: { code: "unexpected" } });
  expect((await sql`SELECT 1 FROM portfolio.place WHERE name = 'common twice'`.execute(db)).rows).toEqual([]);
});

test("a refused part is lost alone", async () => {
  const add = (name: string) => sql`INSERT INTO portfolio.place (user_id, name, kind) VALUES (2, ${name}, 'box')`;
  const rule = await db.transaction().execute(async (trx) => {
    await add("common a").execute(trx);
    const refusedRule = await attempt(trx, () => add("common a").execute(trx));
    await add("common b").execute(trx);
    return refusedRule;
  });
  expect(rule).toBe("place_user_id_name_key");
  expect((await sql`SELECT name FROM portfolio.place WHERE name LIKE 'common %' ORDER BY name`.execute(db)).rows).toEqual([{ name: "common a" }, { name: "common b" }]);
});

test("what is outside the database runs only after the transaction, and cannot turn a saved change into a refusal", async () => {
  const done: string[] = [];
  const write = (fails: boolean) =>
    defineWriting(writing({ ...plain, name: "trial.after", errors: { notFound } }), async ({ after, refuse }) => {
      after(async () => done.push("first"));
      after(() => Promise.reject(new Error("the disk is full")));
      after(async () => done.push("last"));
      return fails ? refuse("notFound") : { data: {} };
    });
  expect(await write(true)(mario, call({}))).toEqual(refused("notFound"));
  expect(done).toEqual([]);
  expect(await write(false)(mario, call({}))).toMatchObject({ ok: true });
  expect(done).toEqual(["first", "last"]);
});

test("what `prepare` does stays also when the writing is refused, and the new session is only for the browser", async () => {
  let attempts = 0;
  const contract = writing({ ...plain, name: "trial.password", input: z.strictObject({ password: z.string() }), errors: { notFound } });
  // `prepare` reads its input, so the three types are written
  const write = defineWriting<typeof contract, never, { right: boolean }>(contract, async ({ ready, refuse, keepSession }) => {
    if (!ready.right) return refuse("notFound");
    keepSession("token");
    return { data: {} };
  }, { prepare: async (_, { password }) => ({ right: password === "right", attempts: ++attempts }) });
  const kept: (string | null)[] = [];
  expect(await write(mario, call({ password: "wrong" }), (token) => kept.push(token))).toEqual(refused("notFound"));
  expect(await write(mario, call({ password: "right" }), (token) => kept.push(token))).toEqual({ ok: true, data: {}, changeId: null });
  expect([attempts, kept]).toEqual([2, ["token"]]);
});

test("the undo receives what was kept, says what did not come back and can be refused", async () => {
  let refuses = true;
  const contract = writing({ ...plain, name: "trial.kept", undo: true, input: z.strictObject({ value: z.number() }) });
  const write = defineWriting(contract, async ({ changeId }, { value }) => ({ data: {}, before: { value, changeId } }), {
    undo: async ({ changeId, before, note, refuse }) => {
      if (refuses) refuse("undoRefused", { reason: "taken", copies: null, collections: [] });
      note({ kind: "renamed", name: `${before.value} ${before.changeId === changeId}` });
    },
  });
  const undo = defineUndo([write]);
  const press = call({ value: 7 });
  expect(await write(mario, press)).toEqual({ ok: true, data: {}, changeId: press.changeId });
  expect(await undo(mario, call({ changeId: press.changeId }))).toEqual(refused("undoRefused", { reason: "taken", copies: null, collections: [] }));
  refuses = false;
  expect(await undo(mario, call({ changeId: press.changeId }))).toEqual({ ok: true, data: { notes: [{ kind: "renamed", name: "7 true" }] }, changeId: null });
  expect(() => defineWriting(contract, async () => ({ data: {} }))).toThrow("disagree"); // a missing undo stops the start of the app
});

test("a change can be taken back until the end of the day after, also when its row is still there", async () => {
  const write = defineWriting(writing({ ...plain, name: "trial.old", undo: true }), async () => ({ data: {}, before: {} }), { undo: async () => {} });
  const undo = defineUndo([write]);
  const madeOn = async (moment: ReturnType<typeof sql>) => {
    const press = call({});
    await write(mario, press);
    await sql`UPDATE portfolio.change SET made_at = ${moment} WHERE user_id = ${mario.userId} AND change_id = ${press.changeId}`.execute(db);
    return call({ changeId: press.changeId });
  };
  expect(await undo(mario, await madeOn(sql`current_date - 1`))).toMatchObject({ ok: true });
  const old = await madeOn(sql`current_date - 1 - interval '1 millisecond'`);
  expect(await undo(mario, old)).toEqual(refused("notFound"));
  await sql`UPDATE portfolio.change SET undone_at = made_at WHERE user_id = ${mario.userId} AND change_id = ${old.input.changeId}`.execute(db);
  expect(await undo(mario, old)).toEqual(refused("notFound"));
});

test("a file is refused as soon as it is too large, whatever the header says", async () => {
  const contract = fileRoute({
    name: "trial.file", method: "POST", path: "/api/trial", sends: { types: ["text/csv"], maxBytes: 10 }, input: empty,
    output: z.strictObject({ size: z.number() }), errors: { fileTooLarge },
  });
  const receive = defineFile(contract, async ({ body }) => ({ size: (await body()).length }));
  let pulled = 0;
  const endless = () => new ReadableStream({ pull: (controller) => { pulled++; controller.enqueue(new Uint8Array(4)); } });
  const request = (body: BodyInit, headers = {}) => new Request("http://localhost/api/trial", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  expect(await receive(mario, {}, request("ten bytes!"))).toMatchObject({ ok: true, data: { size: 10 } });
  expect(await receive(mario, {}, request("eleven byte"))).toEqual(refused("fileTooLarge", { maxBytes: 10 }));
  expect(await receive(mario, {}, request("short", { "Content-Length": "11" }))).toEqual(refused("fileTooLarge", { maxBytes: 10 }));
  expect(await receive(mario, {}, request(endless(), { "Content-Length": "4" }))).toEqual(refused("fileTooLarge", { maxBytes: 10 }));
  expect(pulled).toBeLessThan(6);
  expect(await receive(mario, {}, new Request("http://localhost/api/trial", { method: "POST" }))).toMatchObject({ ok: true, data: { size: 0 } });
  const second = defineFile(contract, async ({ refuse }) => refuse("busy"));
  expect(await second(mario, {}, request("ten bytes!"))).toEqual(refused("busy"));
});

test("without a session", async () => {
  const read = defineGuestReading(reading({ ...plain, name: "trial.guest", who: "guest" }), async () => ({}));
  expect(await read({})).toMatchObject({ ok: true });
  const write = defineGuestWriting(writing({ ...plain, name: "trial.signIn", who: "guest" }), async ({ guest, keepSession }) => {
    keepSession(guest.userAgent);
    return {};
  });
  const kept: (string | null)[] = [];
  expect(await write({ sessionId: null, userAgent: "a browser" }, call({}), (token) => kept.push(token))).toEqual({ ok: true, data: {}, changeId: null });
  expect(kept).toEqual(["a browser"]);
  const file = defineGuestFile(fileRoute({ name: "trial.calendar", method: "GET", path: "/api/trial/{code}", who: "guest", returns: ["text/plain"], input: z.strictObject({ code: z.string() }), errors: { notFound } }),
    async ({ refuse }, { code }) => (code === "right" ? new Response("yes") : refuse("notFound")));
  const request = new Request("http://localhost/api/trial/x");
  expect(await file(null, { code: "wrong" }, request)).toEqual(refused("notFound"));
  expect(await file(null, { code: "right" }, request)).toMatchObject({ ok: true, data: expect.any(Response) });
});

test("the first free number after a name", async () => {
  await sql`INSERT INTO portfolio.place (user_id, name, kind) SELECT 2, name, 'box' FROM unnest('{common c,Common C (2),common c (4)}'::text[]) name`.execute(db);
  expect(await freeName(db, "place", "2", "common d")).toBe("common d");
  expect(await freeName(db, "place", "2", " COMMON C ")).toBe(" COMMON C (3)");
  expect(await freeName(db, "place", "1", "common c")).toBe("common c");
});
