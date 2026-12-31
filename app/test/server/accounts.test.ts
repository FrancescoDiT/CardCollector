import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as accounts from "@/server/accounts/accounts.ts";
import { asGuest } from "@/server/accounts/password.ts";
import { browserOf, sessionIdOf } from "@/server/accounts/sessions.ts";
import { db, sql, type Trx } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import { viewerOf, type Viewer } from "@/server/session.ts";
import * as settings from "@/server/settings/settings.ts";
import { PASSWORD } from "../database/people.ts";
import { asOwner } from "./cards.ts";
import { anna, call, done, forget, gone, mario, refused } from "./help.ts";
import { completePerson, tablesOf } from "./tables.ts";

const GOOD = "three foils under the desk";
const OTHER = "a binder with nine pockets";
const wrongCredentials = refused("wrongCredentials");

let log = vi.spyOn(console, "log");
beforeEach(() => void (log = vi.spyOn(console, "log").mockImplementation(() => {})));
afterEach(() => log.mockRestore());

/** What the browser keeps: the token of the cookie, or null after a sign out. */
type Browser = { token: string | null; userAgent: string | null };
const browser = (userAgent: string | null = null): Browser => ({ token: null, userAgent });
const guest = ({ token, userAgent }: Browser) => ({ sessionId: token && sessionIdOf(token), userAgent });
const keep = (from: Browser) => (token: string | null) => void (from.token = token);

const register = (from: Browser, name: string, password = GOOD) => accounts.register(guest(from), call({ name, password }), keep(from));
const signIn = (from: Browser, name: string, password = GOOD) => accounts.signIn(guest(from), call({ name, password }), keep(from));
const viewerIn = async ({ token }: Browser) => (token ? viewerOf(sessionIdOf(token)) : null);
/** Somebody who has just registered. */
async function newcomer(name = `n${crypto.randomUUID().slice(0, 12)}`, from = browser()) {
  done(await register(from, name));
  return { name, from, who: (await viewerIn(from))! };
}

/** `wait` is in seconds, by tens: on a busy computer some have already passed. */
type Credential = { tries: number; wait: number | null; hash: string };
const credentialOf = async (name: string) =>
  (await sql<Credential>`
    SELECT failed_attempts AS tries, (ceil(extract(epoch FROM blocked_until - now()) / 10) * 10)::int AS wait, password_hash AS hash
      FROM auth.credential JOIN portfolio.app_user USING (user_id) WHERE lower(username) = lower(${name})`.execute(db)).rows[0]!;
/** As if the wait had ended. */
const waited = (name: string, tries?: number) =>
  sql`UPDATE auth.credential c SET blocked_until = now() - interval '1 second', failed_attempts = coalesce(${tries ?? null}, failed_attempts)
        FROM portfolio.app_user u WHERE u.user_id = c.user_id AND u.username = ${name}`.execute(db);

/** Does something while the person is locked, as soon as the other work waits for them. */
async function meanwhile<Answer>({ userId }: Viewer, start: () => Promise<Answer>, work: (trx: Trx) => Promise<unknown>): Promise<Answer> {
  let answer!: Promise<Answer>;
  await db.transaction().execute(async (trx) => {
    await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${userId} FOR NO KEY UPDATE`.execute(trx);
    answer = start();
    for (let waiting = false; !waiting; await new Promise((later) => setTimeout(later, 5))) {
      const { rows } = await sql`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`.execute(db);
      waiting = rows.length > 0;
    }
    await work(trx);
  });
  return answer;
}

// ---------- registration ----------

test("who registers is signed in, has nothing, and finds English with Italian cards", async () => {
  const { from, who, name } = await newcomer("Lucia.Verdi");
  expect(who).toMatchObject({ userName: name, administrator: false, language: "en", cardLanguage: "it", currency: "EUR", priceSourceId: null });
  expect(done(await accounts.profile(who, {})).data).toEqual({ registeredAt: expect.any(String), copies: 0, collections: 0, empty: true });
  expect(who.sessionId).toBe(sessionIdOf(from.token!));
  expect(from.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
});

test("a name is taken also with other capital letters, by a closed account, and by a registration at the same moment", async () => {
  for (const name of ["anna", "ANNA", "gone", "Gone"]) expect(await register(browser(), name)).toEqual(refused("nameTaken"));
  const answers = await Promise.all(["Twins", "twins", "TWINS"].map((name) => register(browser(), name)));
  expect(answers.map((answer) => (answer.ok ? "ok" : answer.error.code)).sort()).toEqual(["nameTaken", "nameTaken", "ok"]);
  expect(await signIn(browser(), "tWiNs")).toMatchObject({ ok: true });
});

test("a name or a password that is not good is refused, and says why", async () => {
  for (const name of ["ab", "x".repeat(31), ".mario", "luca rossi", "nicolò"]) expect(await register(browser(), name)).toMatchObject({ error: { code: "invalidInput" } });
  const why = async (password: string) => register(browser(), "somebody.new", password);
  expect(await why("fourteen chars")).toEqual(refused("passwordRefused", { reason: "tooShort" }));
  expect(await why("x y".repeat(43))).toEqual(refused("passwordRefused", { reason: "tooLong" }));
  expect(await why("Somebody.New2026")).toEqual(refused("passwordRefused", { reason: "onlyNames" }));
  expect(await why("qwertyuiopasdfgh")).toEqual(refused("passwordRefused", { reason: "common" }));
  expect(await why("quindici lettere")).toMatchObject({ ok: true });
});

test("with the registration closed nobody registers, also with a form that was open, and the others still sign in", async () => {
  done(await accounts.setRegistration(mario, call({ open: false })));
  expect(done(await accounts.registration({})).data).toEqual({ open: false });
  expect(await register(browser(), "too.late")).toEqual(refused("registrationClosed"));
  expect(await signIn(browser(), "anna", PASSWORD)).toMatchObject({ ok: true });
  done(await accounts.setRegistration(mario, call({ open: true })));
  expect(done(await accounts.registration({})).data).toEqual({ open: true });

  // It is closed after the first look, while the password is computed.
  let answer!: ReturnType<typeof register>;
  await db.transaction().execute(async (trx) => {
    await sql`UPDATE auth.registration SET is_open = false`.execute(trx);
    answer = register(browser(), "too.late");
    await new Promise((later) => setTimeout(later, 300));
  });
  expect(await answer).toEqual(refused("registrationClosed"));
  // Without its row it is closed too.
  await asOwner((owner) => owner.query("DELETE FROM auth.registration"));
  expect(done(await accounts.registration({})).data).toEqual({ open: false });
  expect(await accounts.setRegistration(mario, call({ open: true }))).toEqual(refused("notFound"));
  await asOwner((owner) => owner.query("INSERT INTO auth.registration DEFAULT VALUES"));
  expect(await accounts.setRegistration({ ...anna, administrator: true }, call({ open: false }))).toEqual(refused("notFound")); // the table says the role
  expect(done(await accounts.registration({})).data).toEqual({ open: true });
});

// ---------- sign in ----------

test("the fifth wrong password in a row starts a wait, which doubles up to an hour, and after a hundred nobody can try", async () => {
  const { name } = await newcomer();
  for (let i = 1; i <= 4; i++) expect(await signIn(browser(), name, OTHER)).toEqual(wrongCredentials);
  expect(await credentialOf(name)).toMatchObject({ tries: 4, wait: null });
  expect(await signIn(browser(), name, OTHER)).toEqual(wrongCredentials);
  expect(await credentialOf(name)).toMatchObject({ tries: 5, wait: 30 });
  expect(await signIn(browser(), name)).toEqual(wrongCredentials); // the right one, during the wait
  expect((await credentialOf(name)).tries).toBe(5);

  const waits = [];
  for (let tries = 6; tries <= 14; tries++) {
    await waited(name);
    await signIn(browser(), name, OTHER);
    waits.push((await credentialOf(name)).wait);
  }
  expect(waits).toEqual([60, 120, 240, 480, 960, 1920, 3600, 3600, 3600]);
  await waited(name);
  expect(await signIn(browser(), name)).toMatchObject({ ok: true });
  expect(await credentialOf(name)).toMatchObject({ tries: 0, wait: null });

  await waited(name, 99);
  expect(await signIn(browser(), name, OTHER)).toEqual(wrongCredentials);
  await waited(name);
  expect(await signIn(browser(), name)).toEqual(wrongCredentials);
  expect((await credentialOf(name)).tries).toBe(100);
});

test("many wrong passwords at the same moment do not get around the count", async () => {
  const { name } = await newcomer();
  await Promise.all(Array.from({ length: 20 }, () => signIn(browser(), name, OTHER)));
  expect(await credentialOf(name)).toMatchObject({ tries: 5, wait: 30 });
});

test("when too many ask without a session the server says that it is busy, counts no try, and goes on for who is signed in", async () => {
  const { name, who } = await newcomer();
  let leave!: () => void;
  const gone = new Promise<void>((go) => (leave = go));
  const crowd = Array.from({ length: 30 }, () => asGuest(() => gone));
  for (const password of [GOOD, OTHER]) expect(await signIn(browser(), name, password)).toEqual(refused("busy"));
  expect(await register(browser(), "one.too.many")).toEqual(refused("busy"));
  expect(await credentialOf(name)).toMatchObject({ tries: 0, wait: null });
  done(await accounts.changePassword(who, call({ current: GOOD, next: OTHER }), () => {}));
  leave();
  await Promise.all(crowd);
  expect(await signIn(browser(), name, OTHER)).toMatchObject({ ok: true });
});

test("an unknown name, a closed account, a wrong password and an account that waits: the same answer in about the same time", async () => {
  const { name } = await newcomer();
  const { name: waiting } = await newcomer();
  await sql`UPDATE auth.credential c SET failed_attempts = 5, blocked_until = now() + interval '1 hour' FROM portfolio.app_user u WHERE u.user_id = c.user_id AND username = ${waiting}`.execute(db);
  const cases: [string, string][] = [[name, OTHER], ["nobody.here", GOOD], ["gone", PASSWORD], [waiting, GOOD], ["not a name", GOOD], [name, "x".repeat(129)]];
  const times = cases.map((): number[] => []);
  for (let round = 0; round < 7; round++) {
    for (const [i, [who, password]] of cases.entries()) {
      const start = performance.now();
      expect(await signIn(browser(), who, password)).toEqual(wrongCredentials);
      times[i]!.push(performance.now() - start);
    }
    await sql`UPDATE auth.credential SET failed_attempts = 0, blocked_until = NULL FROM portfolio.app_user u WHERE u.user_id = credential.user_id AND username = ${name}`.execute(db);
  }
  const middle = (list: number[]) => list.sort((a, b) => a - b)[3]!;
  const [wrong, ...others] = times.map(middle) as [number, ...number[]];
  for (const [i, other] of others.entries()) expect(other, cases[i + 1]![0]).toBeGreaterThan(wrong / 3); // without the hash it is thirty times less
  expect(Math.max(...others)).toBeLessThan(wrong * 3);
});

test("a sign in while the password changes, or while the account closes, leaves no session", async () => {
  const { name, who } = await newcomer();
  const hash = "$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2E$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g";
  const late = browser();
  expect(await meanwhile(who, () => signIn(late, name), async (trx) => {
    await sql`UPDATE auth.credential SET password_hash = ${hash} WHERE user_id = ${who.userId}`.execute(trx);
    await sql`DELETE FROM auth.session WHERE user_id = ${who.userId}`.execute(trx);
  })).toEqual(wrongCredentials);
  const other = await newcomer();
  expect(await meanwhile(other.who, () => signIn(late, other.name), (trx) => sql`UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = ${other.who.userId}`.execute(trx))).toEqual(wrongCredentials);
  expect(late.token).toBeNull();
  const { rows } = await sql`SELECT 1 FROM auth.session WHERE user_id IN (${who.userId}, ${other.who.userId}) AND created_at > now() - interval '1 hour' AND token_hash <> decode(${other.who.sessionId}, 'hex')`.execute(db);
  expect(rows).toEqual([]);
});

// ---------- sessions ----------

test("a session that has ended, one that never was and the one of a closed account are nobody", async () => {
  const { from, who, name } = await newcomer();
  expect(await viewerIn(from)).toMatchObject({ userName: name });
  expect(await viewerOf(sessionIdOf("invented"))).toBeNull();
  expect(await viewerOf(sessionIdOf("gone"))).toBeNull();
  await sql`UPDATE auth.session SET created_at = now() - interval '30 days', expires_at = now() - interval '1 second' WHERE user_id = ${who.userId}`.execute(db);
  expect(await viewerIn(from)).toBeNull();
  done(await signIn(browser(), name));
  expect((await tablesOf(who)).session).toHaveLength(1); // the ended one is gone
});

test("signing in again ends the session that the browser had, also the one of somebody else, and signing out ends it for good", async () => {
  const [first, second] = [await newcomer(), await newcomer()];
  const old = first.from.token!;
  done(await signIn(first.from, second.name));
  expect(await viewerOf(sessionIdOf(old))).toBeNull();
  expect(await viewerIn(first.from)).toMatchObject({ userName: second.name });
  expect(await viewerIn(second.from)).toMatchObject({ userName: second.name });

  const token = first.from.token!;
  done(await accounts.signOut(guest(first.from), call({}), keep(first.from)));
  expect([first.from.token, await viewerOf(sessionIdOf(token))]).toEqual([null, null]);
  expect(await viewerIn(second.from)).not.toBeNull();
  done(await accounts.signOut({ sessionId: sessionIdOf(token), userAgent: null }, call({}), keep(first.from))); // it had already ended
});

test("the list has this browser first, then the last ones, each with its name, and one can be ended", async () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  const phone = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
  const { name, who } = await newcomer(undefined, browser(mac));
  const [safari, unknown] = [browser(phone), browser("curl/8.7.1")];
  done(await signIn(safari, name));
  done(await signIn(unknown, name));
  const listed = async () => done(await accounts.sessions(who, {})).data.sessions;
  const all = await listed();
  expect(all.map(({ current, browser, system }) => [current, browser, system])).toEqual([[true, "Chrome", "macOS"], [false, null, null], [false, "Safari", "iPhone"]]);
  expect(Date.parse(all[0]!.endsAt) - Date.parse(all[0]!.signedInAt)).toBeCloseTo(30 * 86_400_000, -4); // the clock can change its hour meanwhile
  expect(JSON.stringify(all)).not.toContain(safari.token);

  const { sessionId } = all[2]!;
  expect(await accounts.endSession(anna, call({ sessionId }))).toEqual(refused("notFound"));
  done(await accounts.endSession(who, call({ sessionId })));
  expect([await viewerIn(safari), await viewerIn(unknown)]).toEqual([null, expect.anything()]);
  expect(await accounts.endSession(who, call({ sessionId }))).toEqual(refused("notFound"));
});

test("with fifty open sessions one more ends the oldest", async () => {
  const { name, who } = await newcomer();
  await sql`INSERT INTO auth.session (token_hash, user_id, created_at, expires_at)
            SELECT sha256(('many ' || n)::bytea), ${who.userId}, now() - n * interval '1 hour', now() + interval '1 day' FROM generate_series(1, 49) n`.execute(db);
  const ids = async () => done(await accounts.sessions(who, {})).data.sessions.map(({ sessionId }) => sessionId);
  expect(await ids()).toHaveLength(50);
  expect(await ids()).toContain(sessionIdOf("many 49"));
  done(await signIn(browser(), name));
  expect(await ids()).toHaveLength(50);
  expect(await ids()).not.toContain(sessionIdOf("many 49"));
  expect(await ids()).toContain(sessionIdOf("many 48"));
});

test("the name of a browser, which always names others too", () => {
  const like = "AppleWebKit/537.36 (KHTML, like Gecko)";
  const cases: [string | null, string | null, string | null][] = [
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${like} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`, "Edge", "Windows"],
    [`Mozilla/5.0 (Linux; Android 10; K) ${like} Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0`, "Edge", "Android"],
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${like} Chrome/142.0.0.0 Safari/537.36 OPR/126.0.0.0`, "Opera", "macOS"],
    [`Mozilla/5.0 (Linux; Android 10; K) ${like} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`, "Samsung Internet", "Android"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox", "Linux"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15", "Firefox", "iPhone"],
    ["Mozilla/5.0 (iPad; CPU OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1", "Chrome", "iPad"],
    [`Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${like} Chrome/143.0.0.0 Safari/537.36`, "Chrome", "ChromeOS"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15", "Safari", "macOS"],
    ["curl/8.7.1", null, null],
    [null, null, null],
  ];
  for (const [text, browser, system] of cases) expect(browserOf(text), text ?? "").toEqual({ browser, system });
});

// ---------- the changes that ask for the password ----------

/** The changes that ask for the password, each with a right input except for it. */
const asking: [string, (who: Viewer, password: string) => Promise<{ ok: boolean; error?: { code: string; details: unknown } }>][] = [
  ["changeName", (who, password) => accounts.changeName(who, call({ name: `c${crypto.randomUUID().slice(0, 12)}`, password }))],
  ["changePassword", (who, current) => accounts.changePassword(who, call({ current, next: OTHER }), () => {})],
  ["deleteAccount", (who, password) => accounts.deleteAccount(who, call({ password }), () => {})],
];

test.each(asking)("%s: a wrong password changes nothing and counts, and says until when to wait", async (_, change) => {
  const { name, who } = await newcomer();
  const without = async () => ({ ...(await tablesOf(who)), credential: null });
  const before = await without();
  for (let i = 1; i <= 5; i++) expect(await change(who, OTHER)).toEqual(refused("wrongPassword"));
  const waiting = await change(who, GOOD);
  expect(waiting).toEqual(refused("mustWait", { until: expect.any(String) }));
  const { until } = waiting.error!.details as { until: string };
  expect(Date.parse(until) - Date.now()).toBeGreaterThan(25_000);
  expect(Date.parse(until) - Date.now()).toBeLessThan(31_000);
  expect(await signIn(browser(), name)).toEqual(wrongCredentials); // one count for the two doors
  await waited(name, 100);
  expect(await change(who, GOOD)).toEqual(refused("mustWait", { until: null }));
  expect(await without()).toEqual(before);
  await waited(name, 7);
  expect(await change(who, GOOD)).toMatchObject({ ok: true });
  expect((await tablesOf(who)).credential).toMatchObject([{ failed_attempts: 0, blocked_until: null }]);
  await forget(who);
});

test("right passwords of a change that is refused for another reason start no wait", async () => {
  const { name, who } = await newcomer();
  for (let i = 1; i <= 7; i++) expect(await accounts.changeName(who, call({ name: "Anna", password: GOOD }))).toEqual(refused("nameTaken"));
  expect(await credentialOf(name)).toMatchObject({ tries: 0, wait: null });
  expect(await accounts.changeName(who, call({ name: "gone", password: GOOD }))).toEqual(refused("nameTaken"));
});

test("a new name, also the same one with other capital letters", async () => {
  const { who, from } = await newcomer("carlo.bianchi");
  done(await accounts.changeName(who, call({ name: "Carlo.Bianchi", password: GOOD })));
  expect(await viewerIn(from)).toMatchObject({ userName: "Carlo.Bianchi" });
  done(await accounts.changeName(who, call({ name: "carlo.b", password: GOOD })));
  expect(await signIn(browser(), "carlo.bianchi")).toEqual(wrongCredentials);
  expect(await signIn(browser(), "CARLO.B")).toMatchObject({ ok: true });
  expect(await accounts.changeName(who, call({ name: "no", password: GOOD }))).toMatchObject({ error: { code: "invalidInput" } });
});

test("a new password: the other browsers are signed out, this one goes on with a new session", async () => {
  const { name, from, who } = await newcomer(undefined, browser("Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0"));
  const [other, old] = [browser(), from.token!];
  done(await signIn(other, name));
  const change = (current: string, next: string, viewer = who) => accounts.changePassword(viewer, call({ current, next }), keep(from));
  const { rows: [first] } = await sql<{ at: Date }>`SELECT changed_at AS at FROM auth.credential WHERE user_id = ${who.userId}`.execute(db);

  expect(await change(GOOD, "fourteen chars")).toEqual(refused("passwordRefused", { reason: "tooShort" }));
  expect(await change(GOOD, `${name} 2026`)).toEqual(refused("passwordRefused", { reason: "onlyNames" }));
  expect(await change(GOOD, "password password")).toEqual(refused("passwordRefused", { reason: "common" }));
  expect(await change(GOOD, GOOD)).toEqual(refused("passwordRefused", { reason: "same" }));
  expect(await change(OTHER, OTHER)).toEqual(refused("wrongPassword")); // it does not say whether the new one is the one in use
  expect([from.token, (await viewerIn(other))?.userName]).toEqual([old, name]);

  done(await change(GOOD, OTHER));
  expect(from.token).not.toBe(old);
  expect([await viewerOf(sessionIdOf(old)), await viewerIn(other)]).toEqual([null, null]);
  const now = (await viewerIn(from))!;
  expect(done(await accounts.sessions(now, {})).data.sessions).toMatchObject([{ current: true, browser: "Firefox", system: "Linux" }]);
  const { rows: [second] } = await sql<{ at: Date }>`SELECT changed_at AS at FROM auth.credential WHERE user_id = ${who.userId}`.execute(db);
  expect(second!.at.getTime()).toBeGreaterThan(first!.at.getTime());
  expect(await signIn(browser(), name, GOOD)).toEqual(wrongCredentials);
  expect(await signIn(browser(), name, OTHER)).toMatchObject({ ok: true });
});

test("two windows that change the password at the same moment: one of them changes it", async () => {
  const { name, who } = await newcomer();
  const next = [OTHER, "the third one of today"];
  const kept: (string | null)[] = [];
  const answers = await Promise.all(next.map((password) => accounts.changePassword(who, call({ current: GOOD, next: password }), (token) => kept.push(token))));
  expect(answers.map(({ ok }) => ok).sort()).toEqual([false, true]);
  expect(answers).toContainEqual(refused("wrongPassword"));
  const right = next[answers.findIndex(({ ok }) => ok)]!;
  expect(kept.filter((token) => token !== null)).toHaveLength(1);
  expect((await tablesOf(who)).session).toHaveLength(1);
  expect(await signIn(browser(), name, right)).toMatchObject({ ok: true });
});

test("a change that was confirmed with a password replaced meanwhile is refused", async () => {
  for (const [, change] of asking) {
    const { who } = await newcomer();
    const answer = await meanwhile(who, () => change(who, GOOD), (trx) =>
      sql`UPDATE auth.credential SET password_hash = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2E$aGFzaGhhc2g' WHERE user_id = ${who.userId}`.execute(trx));
    expect(answer).toEqual(refused("wrongPassword"));
  }
});

test("a deleted account is closed, and its cards stay", async () => {
  const who = await completePerson();
  const before = await tablesOf(who);
  const token: (string | null)[] = [];
  done(await accounts.deleteAccount(who, call({ password: PASSWORD }), (now) => token.push(now)));
  expect(token).toEqual([null]);
  const after = await tablesOf(who);
  expect(after).toEqual({ ...before, session: [], app_user: [{ ...before.app_user![0], deleted_at: expect.any(String), calendar_token: null }] });
  expect(await viewerOf(who.sessionId)).toBeNull();
  expect(await signIn(browser(), who.userName, PASSWORD)).toEqual(wrongCredentials);
  expect(await register(browser(), who.userName)).toEqual(refused("nameTaken"));
  for (const change of [accounts.deleteAccount(who, call({ password: "not even looked at" })), places.create(who, call({ name: "Box", kind: "box" })), settings.change(who, call({ mode: "dark" }))]) {
    expect(await change).toEqual(refused("signedOut"));
  }
  expect((await tablesOf(who)).credential).toEqual(before.credential);
});

test("the administrator cannot delete the own account", async () => {
  const before = await tablesOf(mario);
  expect(await accounts.deleteAccount(mario, call({ password: PASSWORD }))).toEqual(refused("administratorStays"));
  expect(await tablesOf(mario)).toEqual(before);
});

test("the top of the account page: every game together, and whether there is anything at all", async () => {
  const { copies, collections, empty } = done(await accounts.profile(mario, {})).data;
  const tables = await tablesOf(mario);
  expect([copies, collections, empty]).toEqual([tables.holding!.reduce((sum, { quantity }) => sum + Number(quantity), 0), tables.collection!.length, false]);
  const { who } = await newcomer();
  const isEmpty = async () => done(await accounts.profile(who, {})).data.empty;
  const { rows: [version] } = await sql<{ v: string; p: string }>`SELECT variant_id AS v, printing_id AS p FROM catalog.printing_variant LIMIT 1`.execute(db);
  const things: [string, ReturnType<typeof sql>][] = [
    ["place", sql`INSERT INTO portfolio.place (user_id, name, kind) VALUES (${who.userId}, 'Box', 'box')`],
    ["collection", sql`INSERT INTO portfolio.collection (user_id, name) VALUES (${who.userId}, 'One')`],
    ["custom_set", sql`INSERT INTO portfolio.custom_set (user_id, name) VALUES (${who.userId}, 'One')`],
    ["wishlist_item", sql`INSERT INTO portfolio.wishlist_item (user_id, printing_id) VALUES (${who.userId}, ${version!.p})`],
    ["price_alert", sql`INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) VALUES (${who.userId}, ${version!.v}, 'above', 1, 'EUR')`],
    ["saved_filter", sql`INSERT INTO portfolio.saved_filter (user_id, name, criteria) VALUES (${who.userId}, 'One', '{}')`],
  ];
  for (const [table, insert] of things) {
    expect(await isEmpty(), table).toBe(true);
    await insert.execute(db);
    expect(await isEmpty(), table).toBe(false);
    await sql`DELETE FROM ${sql.table(`portfolio.${table}`)} WHERE user_id = ${who.userId}`.execute(db);
  }
  await sql`INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (${who.userId}, ${version!.v}, 'en', 'NM')`.execute(db);
  expect(await isEmpty()).toBe(true); // what an undo leaves
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, d, 'correction' FROM portfolio.holding, unnest('{1,-1}'::int[]) d WHERE user_id = ${who.userId}`.execute(db);
  expect(await isEmpty()).toBe(false); // none any more, but there is a history
});

// ---------- the administrator ----------

test("the list of the open accounts: names and days, the newest first, and nothing else", async () => {
  const { who, name } = await newcomer();
  const { accounts: all } = done(await accounts.list(mario, {})).data;
  expect(all[0]).toEqual({ userId: who.userId, name, registeredAt: expect.any(String), administrator: false });
  expect(all.filter(({ administrator }) => administrator)).toMatchObject([{ userId: mario.userId, name: "mario" }]);
  expect(all.map((one) => one.name)).toContain("anna");
  expect(all.map((one) => one.name)).not.toContain("gone");
  const days = all.map(({ registeredAt }) => registeredAt);
  expect(days).toEqual(days.toSorted().toReversed());
  expect(await accounts.list(anna, {})).toEqual(refused("notFound"));
  expect(await accounts.list({ ...anna, administrator: true }, {})).toEqual(refused("notFound")); // the table says the role
});

test("closing the account of somebody else: it needs the right password, and only an account that can be closed", async () => {
  const who = await completePerson();
  const close = (userId: string, password = PASSWORD, administrator = mario) => accounts.close(administrator, call({ userId, password }));
  for (const userId of [mario.userId, gone.userId, "999999999"]) expect(await close(userId, "a wrong password")).toEqual(refused("notFound"));
  expect(await credentialOf("mario")).toMatchObject({ tries: 0 }); // a wrong id costs no try
  for (const other of [anna, { ...anna, administrator: true }]) expect(await close(who.userId, PASSWORD, other)).toEqual(refused("notFound"));
  expect(await credentialOf("anna")).toMatchObject({ tries: 0 });

  const before = await tablesOf(who);
  expect(await close(who.userId, "a wrong password")).toEqual(refused("wrongPassword"));
  expect(await tablesOf(who)).toEqual(before);
  expect(await credentialOf("mario")).toMatchObject({ tries: 1 });
  done(await close(who.userId));
  expect(await credentialOf("mario")).toMatchObject({ tries: 0 });
  expect(await tablesOf(who)).toEqual({ ...before, session: [], app_user: [{ ...before.app_user![0], deleted_at: expect.any(String), calendar_token: null }] });
  expect([await viewerOf(who.sessionId), await signIn(browser(), who.userName, PASSWORD)]).toEqual([null, wrongCredentials]);
  expect(await close(who.userId)).toEqual(refused("notFound"));

  await sql`UPDATE portfolio.app_user SET deleted_at = NULL WHERE user_id = ${who.userId}`.execute(db); // as the panel gives it back
  expect(await signIn(browser(), who.userName, PASSWORD)).toMatchObject({ ok: true });
});

test("an account closed by two windows, or while the administrator writes, and the wait of the administrator", async () => {
  const { who } = await newcomer();
  const press = () => accounts.close(mario, call({ userId: who.userId, password: PASSWORD }));
  const answers = await Promise.all([press(), press()]);
  expect(answers.map(({ ok }) => ok).sort()).toEqual([false, true]);
  expect(answers).toContainEqual(refused("notFound"));
  const { who: other } = await newcomer();
  await sql`UPDATE auth.credential SET failed_attempts = 5, blocked_until = now() + interval '30 seconds' WHERE user_id = ${mario.userId}`.execute(db);
  expect(await accounts.close(mario, call({ userId: other.userId, password: PASSWORD }))).toEqual(refused("mustWait", { until: expect.any(String) }));
  await waited("mario", 0);
});

test("a sign in at the moment of the closing leaves no session, in both orders", async () => {
  for (let i = 0; i < 10; i++) {
    const { who, name } = await newcomer();
    const from = browser();
    await Promise.all([accounts.close(mario, call({ userId: who.userId, password: PASSWORD })), signIn(from, name)]);
    expect((await tablesOf(who)).session).toEqual([]);
    expect(await viewerIn(from)).toBeNull();
  }
});

// ---------- secrets ----------

test("neither the database nor the log has a password or a token", async () => {
  const { name, from, who } = await newcomer();
  done(await accounts.changePassword(who, call({ current: GOOD, next: OTHER }), keep(from)));
  await signIn(browser(), name, "a wrong one of today");
  const saved = JSON.stringify(await tablesOf(who));
  const written = log.mock.calls.flat().join("\n");
  expect(written).toContain("accounts.signIn");
  for (const secret of [GOOD, OTHER, "a wrong one of today", from.token!]) {
    for (const text of [saved, written]) expect(text).not.toContain(secret);
    for (const text of [saved, written]) expect(text).not.toContain(Buffer.from(secret).toString("hex"));
  }
  expect(written).not.toContain(name);
});

// The last one, because it erases everybody.
test("the first who registers is the administrator, and nobody else", async () => {
  await asOwner(async (owner) => {
    await owner.query("UPDATE portfolio.app_user SET is_admin = false, deleted_at = now(), calendar_token = NULL");
    await owner.query("DELETE FROM portfolio.app_user");
  });
  const [first, second] = [browser(), browser()];
  const answers = await Promise.all([register(first, "mario"), register(second, "anna")]);
  expect(answers.map(({ ok }) => ok)).toEqual([true, true]);
  expect([(await viewerIn(first))!.administrator, (await viewerIn(second))!.administrator].sort()).toEqual([false, true]);
});
