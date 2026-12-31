// The cookie and the first query of every page, through the doors of src/server/next.ts. In place of the browser there is a jar of cookies.
import { beforeEach, expect, test, vi } from "vitest";
import { startingSettings } from "@/contracts/settings.ts";
import * as accounts from "@/server/accounts/accounts.ts";
import { sessionIdOf } from "@/server/accounts/sessions.ts";
import { db, sql } from "@/server/db.ts";
import { LOOK } from "@/lib/look.ts";
import { settingsNow } from "@/server/look.ts";
import { action, guestAction, pageData } from "@/server/next.ts";
import { viewerNow, viewerOf } from "@/server/session.ts";
import * as settings from "@/server/settings/settings.ts";
import { PASSWORD } from "../database/people.ts";
import { asOwner } from "./cards.ts";
import { call, done, newPerson, refused } from "./help.ts";

type Cookie = { value: string; secure: boolean; httpOnly: boolean; sameSite: string; path: string; maxAge: number };
const now = vi.hoisted(() => ({ headers: {} as Record<string, string>, jar: new Map<string, unknown>() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(now.headers),
  cookies: async () => ({ get: (name: string) => now.jar.get(name), set: (name: string, value: string, rest: object) => now.jar.set(name, { value, ...rest }) }),
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => {
  const stop = (what: string) => (to = "") => { throw new Error(`${what} ${to}`.trim()); };
  return { redirect: stop("redirect"), notFound: stop("notFound") };
});

const PLAIN = { host: "192.168.1.20:3100", origin: "http://192.168.1.20:3100" };
const HTTPS = { "host": "app:3100", "x-forwarded-host": "server.local", "x-forwarded-proto": "https", "origin": "https://server.local" };
const jar = now.jar as Map<string, Cookie>;
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  now.headers = PLAIN;
  jar.clear();
});

const register = guestAction(accounts.register);
const signIn = guestAction(accounts.signIn);
const signOut = guestAction(accounts.signOut);
const me = { name: "anna", password: PASSWORD };

test("on a plain address the cookie has its long name and no Secure, with HTTPS the browser protects it", async () => {
  const cookie = { value: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 };
  expect(await signIn(call(me), null)).toEqual({ ok: true, data: {}, changeId: null }); // without the token
  expect([...jar]).toEqual([["cardcollector-session", { ...cookie, secure: false }]]);
  expect(await viewerNow()).toMatchObject({ userName: "anna", sessionId: sessionIdOf(jar.get("cardcollector-session")!.value) });

  now.headers = HTTPS;
  expect(await viewerNow()).toBeNull(); // the plain one is never read here
  done(await signIn(call(me), null));
  expect(jar.get("__Host-session")).toEqual({ ...cookie, secure: true });
  expect(await viewerNow()).toMatchObject({ userName: "anna" });

  done(await signOut(call({}), null));
  expect(jar.get("__Host-session")).toMatchObject({ value: "", maxAge: 0, secure: true, path: "/" });
  expect(await viewerNow()).toBeNull();
  now.headers = PLAIN;
  expect(await viewerNow()).toMatchObject({ userName: "anna" }); // another browser, for the server
});

test("a refused sign in leaves the cookie as it was", async () => {
  done(await signIn(call(me), null));
  const before = jar.get("cardcollector-session");
  expect(await signIn(call({ ...me, password: "a wrong one of today" }), null)).toEqual(refused("wrongCredentials"));
  expect(jar.get("cardcollector-session")).toBe(before);
  expect(await viewerNow()).toMatchObject({ userName: "anna" });
});

test("login, registration and sign out are refused from another address, also with only another port or scheme", async () => {
  done(await signIn(call(me), null));
  const wrong = [
    { host: PLAIN.host }, { ...PLAIN, origin: "http://192.168.1.20:3101" }, { ...PLAIN, origin: "https://192.168.1.20:3100" }, { ...PLAIN, origin: "http://other.example.com" }, { ...PLAIN, origin: "null" },
    { host: "cards.example.com", origin: "http://cards.example.com" }, // a name that has to be in APP_ORIGIN
  ];
  const token = jar.get("cardcollector-session");
  for (const headers of wrong) {
    now.headers = headers as typeof PLAIN;
    for (const press of [() => signIn(call(me), null), () => register(call({ name: "from.outside", password: "three foils under the desk" }), null), () => signOut(call({}), null)]) {
      expect(await press()).toEqual(refused("wrongOrigin"));
    }
  }
  now.headers = PLAIN;
  expect(jar.get("cardcollector-session")).toBe(token);
  expect(await viewerNow()).toMatchObject({ userName: "anna" });
  expect((await sql`SELECT 1 FROM portfolio.app_user WHERE username = 'from.outside'`.execute(db)).rows).toEqual([]);
});

test("the cookie of a new password is the one of the new session, and the closed account has none", async () => {
  done(await register(call({ name: "Cookie.Trial", password: "three foils under the desk" }), null));
  const { value: first } = jar.get("cardcollector-session")!;
  const { userId } = (await viewerNow())!;
  done(await action(accounts.changePassword)(call({ current: "three foils under the desk", next: "a binder with nine pockets" }), userId));
  expect(jar.get("cardcollector-session")!.value).not.toBe(first);
  expect(await viewerNow()).toMatchObject({ userId, userName: "Cookie.Trial" });
  done(await action(accounts.deleteAccount)(call({ password: "a binder with nine pockets" }), userId));
  expect(jar.get("cardcollector-session")).toMatchObject({ value: "", maxAge: 0 });
  expect(await viewerNow()).toBeNull();
});

test("without a session a page leads to the login, and with one it has the frame", async () => {
  await expect(pageData((viewer) => settings.frame(viewer, {}))).rejects.toThrow("redirect /login");
  jar.set("cardcollector-session", { value: "invented" } as Cookie);
  await expect(pageData((viewer) => settings.frame(viewer, {}))).rejects.toThrow("redirect /login");
  jar.set("cardcollector-session", { value: "anna" } as Cookie); // her token in test/database/people.ts
  const { rows: [day] } = await sql<{ today: string }>`SELECT current_date AS today`.execute(db);
  expect(await pageData((viewer) => settings.frame(viewer, {}))).toEqual({
    userName: "anna", administrator: false, today: day!.today, rateOn: null, pricesDay: null,
    settings: { ...startingSettings, palette: "felt", accentHue: 101, defaultCondition: "EX", "notice.magic.announced": false },
  });
});

test("without a session only the look and the language come from the cookie, whatever is written in it", async () => {
  const look = async (text: string) => {
    jar.set(LOOK, { value: text } as Cookie);
    return settingsNow();
  };
  expect(await settingsNow()).toEqual(startingSettings);
  const written = { uiLang: "it", palette: "felt", accentHue: null, hideValues: true, currency: "USD", keepCopies: 3 };
  for (const text of [JSON.stringify(written), encodeURIComponent(JSON.stringify(written))]) {
    expect(await look(text)).toEqual({ ...startingSettings, uiLang: "it", palette: "felt", accentHue: null });
  }
  for (const text of ['{"palette":"pink","uiLang":"de","accentHue":999}', "", "not json", "null", "[1]", "%", "7"]) expect(await look(text), text).toEqual(startingSettings);
  await look(JSON.stringify(written));
  jar.set("cardcollector-session", { value: "anna" } as Cookie);
  expect(await settingsNow()).toMatchObject({ uiLang: "en", accentHue: 101 }); // who is signed in has the own ones
});

test("the day of the rate and the day of the prices", async () => {
  const who = await newPerson();
  await sql`INSERT INTO auth.session (token_hash, user_id, expires_at) VALUES (decode(${who.sessionId}, 'hex'), ${who.userId}, now() + interval '1 day')`.execute(db);
  const days = async () => {
    const { rateOn, pricesDay } = (await viewerOf(who.sessionId))!;
    return [rateOn, pricesDay];
  };
  const { rows: [day] } = await sql<Record<"d0" | "d1" | "d2" | "d3" | "d4", string>>`
    SELECT current_date AS d0, current_date - 1 AS d1, current_date - 2 AS d2, current_date - 3 AS d3, current_date - 4 AS d4`.execute(db);
  const { d0, d1, d2, d4 } = day!;
  await asOwner(async (owner) => {
    await owner.query("DELETE FROM market.exchange_rate WHERE rate_on > current_date - 3");
    await owner.query("INSERT INTO market.exchange_rate (rate_on, base, quote, rate) VALUES (current_date + 1, 'EUR', 'USD', 2), (current_date - 1, 'EUR', 'GBP', 2)");
  });
  expect(await days()).toEqual([null, null]);
  await sql`UPDATE portfolio.app_user SET currency = 'USD' WHERE user_id = ${who.userId}`.execute(db);
  expect(await days()).toEqual([day!.d3, null]);

  const run = (game: string, version: string, status = "ok", daysAgo = 0) => asOwner((owner) => owner.query(
    `INSERT INTO ingest.sync_run (job, source_id, source_version, status, stats, started_at, finished_at)
     VALUES ('prices', (SELECT source_id FROM ingest.source WHERE code = 'cardmarket'), $1, $2, $3, now() - $4 * interval '1 day', now())`, [version, status, { game }, daysAgo]));
  await run("magic", d1);
  await run("magic", d0);
  await run("yugioh", d1);
  expect(await days()).toEqual([day!.d3, d1]); // the game that is most behind
  await run("pokemon", d4, "ok", 61); // of a game that has no prices any more
  await run("yugioh", d0, "failed");
  expect(await days()).toEqual([day!.d3, d1]);
  await run("pokemon", d2);
  expect(await days()).toEqual([day!.d3, d2]);
});

test("a new user has the starting settings, and what is saved by hand or was once allowed stops nothing", async () => {
  const who = await newPerson();
  await sql`INSERT INTO auth.session (token_hash, user_id, expires_at) VALUES (decode(${who.sessionId}, 'hex'), ${who.userId}, now() + interval '1 day')`.execute(db);
  expect((await viewerOf(who.sessionId))!.settings).toEqual(startingSettings); // the defaults of the five columns are the ones of the list
  const saved = { "nav": "left", "old.key": 3, "palette": "foil", "accentHue": null, "defaultRange": "7", "currency": "USD" };
  await sql`UPDATE portfolio.app_user SET keep_copies = 9, currency = 'GBP', ui_settings = ${JSON.stringify(saved)}::jsonb WHERE user_id = ${who.userId}`.execute(db);
  const viewer = (await viewerOf(who.sessionId))!;
  expect(viewer.settings).toEqual({ ...startingSettings, palette: "foil", accentHue: null });
  expect(viewer).toMatchObject({ language: "en", cardLanguage: "it", currency: "EUR", rateOn: null });
});
