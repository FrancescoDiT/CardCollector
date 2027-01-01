// The files that arrive and the ones that leave, with real requests to the production build: a download that somebody leaves ends only when Next.js says it (WU-52, step 11).
import { request, type IncomingMessage } from "node:http";
import { expect, test, type App } from "./app.ts";

type Answer = { ok: boolean; data: { draftId: string; turn: number; counts: { rows: number; ready: number } }; error: { code: string } };
const PEOPLE = Array.from({ length: 10 }, (_, i) => `person${i}`);

const by = (app: App, name: string | null, path: string, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${app.line.port}${path}`, { ...init, headers: { ...(name && { Cookie: `cardcollector-session=${name}` }), ...(init.headers as Record<string, string>) } });
const send = async (app: App, name: string | null, body: BodyInit, path = "/api/import?fileName=cards.csv") => {
  const answer = await by(app, name, path, { method: "POST", body, headers: { "Content-Type": "text/csv", Origin: `http://127.0.0.1:${app.line.port}` } });
  return { status: answer.status, ...((await answer.json()) as Answer) };
};
/** Says how long its file is and sends one byte. The answer comes before the rest, and with many bytes on the way the connection can be cut before somebody reads it. */
const announce = (app: App, name: string, bytes: number) =>
  new Promise<number>((done, failed) => {
    const headers = { Cookie: `cardcollector-session=${name}`, Origin: `http://127.0.0.1:${app.line.port}`, "Content-Type": "text/csv", "Content-Length": bytes };
    const asked = request({ host: "127.0.0.1", port: app.line.port, path: "/api/import?fileName=cards.csv", method: "POST", headers });
    asked.on("error", failed).on("response", ({ statusCode }) => { done(statusCode!); asked.destroy(); });
    asked.write("x");
  });
/** Asks for a file and does not read it. With `first` it waits for the first bytes. */
const begin = (app: App, name: string, path: string, first: boolean) =>
  new Promise<{ status: number; leave: () => void }>((done, failed) => {
    const asked = request({ host: "127.0.0.1", port: app.line.port, path, headers: { Cookie: `cardcollector-session=${name}` } });
    const leave = () => void asked.destroy();
    asked.on("error", first ? failed : () => {});
    asked.on("response", (answer: IncomingMessage) => {
      asked.removeAllListeners("error").on("error", () => {});
      if (first) answer.once("readable", () => done({ status: answer.statusCode!, leave }));
    });
    asked.end(() => { if (!first) done({ status: 0, leave }); });
  });
/** Cards enough for almost ten megabytes, or almost sixty with `long` notes: for somebody who does not read, a new Linux keeps up to 38 by itself, and a smaller file ends. */
const manyCards = (app: App, name: string, long = false) => app.sql(`
  WITH person AS (SELECT user_id FROM portfolio.app_user WHERE username = $1),
  kinds AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
            SELECT user_id, variant_id, lang, condition FROM person, catalog.printing_variant, unnest('{it,en,de,fr,es}'::text[]) lang, unnest('{MT,NM,EX,GD,LP,PL,PO}'::text[]) condition
            ON CONFLICT DO NOTHING RETURNING holding_id)
  INSERT INTO portfolio.movement (holding_id, delta, kind, note) SELECT holding_id, 1, 'pack', repeat('a long note ', $2::int) FROM kinds`, [name, long ? 1000 : 120]);
const open = async (app: App) => (await app.sql<{ n: number }>("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%'"))[0]!.n;

test("a file becomes a draft, and its text comes back", async ({ app }) => {
  const text = "code;copies\nMRD-127;2\nLOB-005;1\n";
  const { status, data } = await send(app, "mario", text);
  expect([status, data.turn, data.counts]).toMatchObject([200, 1, { rows: 2, ready: 2 }]);
  const back = await by(app, "mario", `/api/import/${data.draftId}/text`);
  expect([back.status, back.headers.get("content-type"), back.headers.get("cache-control"), await back.text()]).toEqual([200, "text/csv; charset=utf-8", "private, no-store", text]);
  expect(await send(app, "mario", "LOB-005;1", `/api/import?corrects=${data.draftId}`)).toMatchObject({ status: 200, data: { draftId: data.draftId, turn: 2 } });

  expect((await by(app, "anna", `/api/import/${data.draftId}/text`)).status).toBe(404);
  expect(await send(app, "mario", "PK\u0003\u0004\0")).toMatchObject({ status: 415, error: { code: "notText" } });
  expect(await send(app, "mario", "")).toMatchObject({ status: 422, error: { code: "emptyFile" } });
  expect(await announce(app, "mario", 5_000_001)).toBe(413);
  expect(await send(app, null, text)).toMatchObject({ status: 401, error: { code: "signedOut" } });
});

test("the two files arrive whole, with their names", async ({ app }) => {
  await manyCards(app, "mario");
  for (const [path, type, ending] of [["/api/export/everything", "application/json", "json"], ["/api/export/cards", "text/csv", "csv"]] as const) {
    const answer = await by(app, "mario", path);
    expect([answer.status, ...["content-type", "cache-control", "x-content-type-options"].map((name) => answer.headers.get(name))]).toEqual([200, `${type}; charset=utf-8`, "private, no-store", "nosniff"]);
    expect(answer.headers.get("content-disposition")).toMatch(new RegExp(`^attachment; filename="cardcollector-\\d{4}-\\d\\d-\\d\\d\\.${ending}"$`));
    const text = await answer.text();
    expect(text.length).toBeGreaterThan(400_000);
    if (ending === "json") expect(() => JSON.parse(text)).not.toThrow();
    expect((await by(app, null, path)).status).toBe(401);
  }
});

test("who leaves in the middle, or before the first byte, leaves nothing open", async ({ app }) => {
  await manyCards(app, "mario", true);
  const path = "/api/export/everything";
  for (let i = 0; i < 10; i++) {
    // The app can still be at the start of the one that was left before its first byte
    await expect(async () => {
      const middle = await begin(app, "mario", path, true);
      const waiting = await open(app); // the file is larger than what is on the way
      middle.leave();
      expect([middle.status, waiting]).toEqual([200, 1]);
    }).toPass({ timeout: 5_000 });
    await expect.poll(() => open(app)).toBe(0);
    (await begin(app, "mario", path, false)).leave();
  }
  await expect.poll(async () => (await by(app, "mario", path)).status).toBe(200);
  await expect.poll(() => open(app)).toBe(0);
  expect((await by(app, "mario", "/")).status).toBe(200);
});

test("ten people who do not read: three go on, the others hear it, and the pages answer", async ({ app }) => {
  for (const name of PEOPLE) {
    await app.sql("WITH person AS (INSERT INTO portfolio.app_user (username) VALUES ($1) RETURNING user_id) INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT sha256($1::text::bytea), user_id, now() + interval '1 day' FROM person", [name]);
    await manyCards(app, name, true);
  }
  const all = await Promise.all(PEOPLE.map((name) => begin(app, name, "/api/export/everything", true)));
  expect(all.map(({ status }) => status).sort()).toEqual([200, 200, 200, ...Array<number>(7).fill(503)]);
  for (const page of ["/", "/cards", "/api/health"]) expect((await by(app, "mario", page)).status).toBe(200);

  const [going, waiting] = [all.findIndex(({ status }) => status === 200), PEOPLE[all.findIndex(({ status }) => status === 503)]!];
  expect((await by(app, waiting, "/api/export/cards")).status).toBe(503);
  all[going]!.leave();
  await expect.poll(() => open(app)).toBe(2);
  expect((await by(app, waiting, "/api/export/cards")).status).toBe(200);
  for (const { leave } of all) leave();
  await expect.poll(() => open(app)).toBe(0);
});

test("a database that stops cuts the file, and the app goes on", async ({ app }) => {
  await app.sql("BEGIN; LOCK TABLE portfolio.value_daily"); // the last thing in the file, which waits here with the rest already sent
  const answer = await by(app, "mario", "/api/export/everything");
  const stopped = () => app.sql("SELECT pg_stat_clear_snapshot(), pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
  await expect.poll(async () => (await stopped()).length).toBe(1);
  await app.sql("ROLLBACK");
  await expect(answer.text()).rejects.toThrow();
  expect(app.log()).toContain('"result":"interrupted"');
  expect((await by(app, "mario", "/")).status).toBe(200);
});
