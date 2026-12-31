// The calendar of the releases: who can read it, and a file that follows RFC 5545 line by line (WU-49, steps 9 and 10).
import { beforeAll, expect, test, vi } from "vitest";
import type { z } from "zod";
import type * as contracts from "@/contracts/notices.ts";
import * as accounts from "@/server/accounts/accounts.ts";
import { db, sql } from "@/server/db.ts";
import * as notices from "@/server/notices/notices.ts";
import type { Set as Expansion } from "../database/catalogue.ts";
import { PASSWORD } from "../database/people.ts";
import { addCards, asOwner } from "./cards.ts";
import { anna, call, done, mario, newPerson, refused } from "./help.ts";

/** One name in every kind of letter, with all the signs that mean something in the format, and longer than a line. */
const LONG = String.raw`青眼の白龍、ブルーアイズ・ホワイト・ドラゴン, 決闘者の栄光; a \ and a comma, and then a name that is much longer than one line 🐉🐉🐉🐉`;
const release = (slug: string, released: Expansion["released"], more: Partial<Expansion> = {}): Expansion => ({ game: "yugioh", code: slug, slug, name: `Release ${slug}`, released, cards: [], ...more });
const cards = (count: number) => Array.from({ length: count }, (_, i) => ({ number: String(i + 1), name: `Calendar ${i}`, versions: { normal: 1 } }));

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = '2010-01-01'"));
  await addCards(
    release("LONG", 5, { name: LONG, it: "Corto", cards: cards(3) }), release("ONEC", -5, { cards: cards(1) }), release("YEAR", -360, { count: 40, cards: cards(2) }), release("OLDR", -370),
    release("NODY", null), release("NOCO", 0, { code: null }), release("MAIN", 30, { game: "magic", type: "expansion" }), release("PROM", 30, { game: "magic", type: "promo" }), release("POKE", 700, { game: "pokemon", cards: cards(2) }));
});

// ---------- a reader as strict as the document ----------

type Event = Record<string, string>;
/** Reads the text with the rules of RFC 5545 that it uses, and fails where a program could. The keys of an event have their parameters: "DTSTART;VALUE=DATE". */
function read(bytes: Buffer): { calendar: Record<string, string>; events: Event[] } {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!text.endsWith("\r\n") || /[^\r]\n|\r[^\n]/.test(text)) throw new Error("a line does not end with CRLF");
  const lines = text.slice(0, -2).split("\r\n");
  for (const line of lines) {
    if (Buffer.byteLength(line) > 75) throw new Error(`more than 75 bytes: ${line}`);
    if (line.isWellFormed() === false || line.includes("\uFFFD")) throw new Error(`a letter is cut: ${line}`);
  }
  const whole = lines.reduce<string[]>((all, line) => (line.startsWith(" ") ? [...all.slice(0, -1), all.at(-1)! + line.slice(1)] : [...all, line]), []);
  const [calendar, events]: [Record<string, string>, Event[]] = [{}, []];
  let open: Record<string, string> | null = null;
  for (const [i, line] of whole.entries()) {
    const [, name, value] = /^([A-Z-]+(?:;[A-Z-]+=[A-Z-]+)*):(.*)$/.exec(line) ?? [];
    if (!name || value === undefined) throw new Error(`not a property: ${line}`);
    if (line === "BEGIN:VCALENDAR" ? i !== 0 : line === "END:VCALENDAR" ? i !== whole.length - 1 || open !== null : i === 0 || i === whole.length - 1) throw new Error(`out of place: ${line}`);
    if (name === "BEGIN" || name === "END") {
      if (value === "VEVENT" && (name === "BEGIN") === (open !== null)) throw new Error("events one inside the other");
      if (value === "VEVENT" && name === "BEGIN") events.push((open = {}));
      else if (value === "VEVENT") open = null;
      continue;
    }
    const into = open ?? calendar;
    if (name in into) throw new Error(`twice: ${name}`);
    // In a text the signs are written with a backslash, and a backslash before anything else is wrong (3.3.11).
    const isText = ["SUMMARY", "DESCRIPTION", "NAME", "X-WR-CALNAME"].includes(name);
    if (isText && /(?<!\\)(?:\\\\)*[,;]|(?<!\\)(?:\\\\)*\\[^\\;,nN]/.test(value)) throw new Error(`not escaped: ${line}`);
    into[name] = isText ? value.replace(/\\(.)/g, (_, sign: string) => (sign.toLowerCase() === "n" ? "\n" : sign)) : value;
  }
  for (const event of events) for (const name of ["UID", "DTSTAMP", "DTSTART;VALUE=DATE"]) if (!event[name]) throw new Error(`an event without ${name}`);
  return { calendar, events };
}

type Content = z.input<typeof contracts.downloadCalendar.input>;
const ALL: Content = { games: "yugioh,pokemon,magic", lang: "en" };
const from = (host?: string) => new Request("http://localhost/", { headers: host ? { host } : {} });
const feed = (code: string, content = ALL, host?: string) => notices.calendarFeed(null, { code, ...content }, from(host));
const bytesOf = async (answer: Awaited<ReturnType<typeof feed>>) => Buffer.from(await (done(answer).data as Response).arrayBuffer());
const codeOf = async () => done(await notices.createCalendar(who, call({}))).data.code;
let who = mario;
const namesOf = (events: Event[]) => events.map(({ SUMMARY }) => SUMMARY!.replace(/^Release | \(.*$/g, ""));

// ---------- what is inside ----------

test("a program finds every release of the last 12 months and to come, the oldest first", async () => {
  who = await newPerson();
  const { calendar, events } = read(await bytesOf(await feed(await codeOf(), ALL, "cards.internal:8080")));
  expect(calendar).toMatchObject({ VERSION: "2.0", NAME: "Card set releases", "X-WR-CALNAME": "Card set releases" });
  expect(namesOf(events)).toEqual(["YEAR", "ONEC", "NOCO", LONG, "MAIN", "POKE"]);
  expect(new Set(events.map(({ UID }) => UID)).size).toBe(events.length);

  const { rows: [long] } = await sql<{ id: string; day: string; after: string }>`
    SELECT set_id::text AS id, to_char(released_on, 'YYYYMMDD') AS day, to_char(released_on + 1, 'YYYYMMDD') AS after FROM catalog.card_set WHERE slug = 'LONG'`.execute(db);
  expect(events[3]).toEqual({
    UID: `set-${long!.id}@cardcollector`, DTSTAMP: expect.stringMatching(/^\d{8}T\d{6}Z$/), "DTSTART;VALUE=DATE": long!.day, "DTEND;VALUE=DATE": long!.after,
    SUMMARY: `${LONG} (Yu-Gi-Oh!)`, DESCRIPTION: "Yu-Gi-Oh! set, code LONG. 3 cards revealed so far.", URL: `http://cards.internal:8080/sets/${long!.id}`, TRANSP: "TRANSPARENT" });
  expect(events.map(({ DESCRIPTION }) => DESCRIPTION)).toMatchObject({ 0: "Yu-Gi-Oh! set, code YEAR. 40 cards.", 1: "Yu-Gi-Oh! set, code ONEC. 1 card.", 2: "Yu-Gi-Oh! set.", 4: "Magic set, code MAIN." });
});

test("the games and the language are the ones of the address, and the window counts the same releases", async () => {
  who = await newPerson();
  const code = await codeOf();
  const { games } = done(await notices.calendar(who, {})).data;
  expect(games).toEqual([{ game: "yugioh", sets: 4, coming: 1 }, { game: "pokemon", sets: 1, coming: 1 }, { game: "magic", sets: 1, coming: 1 }]);
  for (const { game, sets } of games) expect(read(await bytesOf(await feed(code, { games: game, lang: "en" }))).events).toHaveLength(sets);
  const { calendar, events } = read(await bytesOf(await feed(code, { games: "magic,yugioh", lang: "it" })));
  expect(calendar.NAME).toBe("Uscite delle espansioni");
  expect(namesOf(events)).toEqual(["YEAR", "ONEC", "NOCO", "Corto", "MAIN"]);
  expect(events[3]!.DESCRIPTION).toBe("Espansione Yu-Gi-Oh!, codice LONG. 3 carte rivelate finora.");
  expect(events.every((event) => !("URL" in event))).toBe(true); // this request does not say its address
});

test("a second reading is the same, and a day that moves keeps the event and has a later moment", async () => {
  who = await newPerson();
  const code = await codeOf();
  const eventOf = (bytes: Buffer) => read(bytes).events.find(({ SUMMARY }) => SUMMARY!.startsWith("Release MAIN"))!;
  // The catalogue was read yesterday.
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET updated_at = now() - interval '1 day'"));
  const first = await bytesOf(await feed(code));
  expect(await bytesOf(await feed(code))).toEqual(first);

  // As the imports write it: the moment moves with the day (test/jobs/catalogue).
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = released_on + 7, updated_at = now() WHERE slug = 'MAIN'"));
  const [before, after] = [eventOf(first), eventOf(await bytesOf(await feed(code)))];
  expect(after.UID).toBe(before.UID);
  expect(after["DTSTART;VALUE=DATE"]! > before["DTSTART;VALUE=DATE"]!).toBe(true);
  expect(after.DTSTAMP! > before.DTSTAMP!).toBe(true);
});

// ---------- who can read it ----------

test("the headers of the file, which no cache keeps, for the address and for the download", async () => {
  who = await newPerson();
  const answers = [await feed(await codeOf()), await notices.downloadCalendar(who, ALL, from())].map((answer) => done(answer).data as Response);
  for (const { status, headers } of answers) {
    expect([status, headers.get("content-type"), headers.get("content-disposition"), headers.get("cache-control")]).toEqual([
      200, "text/calendar; charset=utf-8", 'inline; filename="cardcollector.ics"', "no-store"]);
  }
  const [address, download] = await Promise.all(answers.map(async (answer) => Buffer.from(await answer.arrayBuffer())));
  expect(download).toEqual(address);
});

test("the address is one for each person, and stops at once when it is replaced or removed", async () => {
  who = await newPerson();
  const nobody = refused("notFound");
  expect(done(await notices.calendar(who, {})).data.code).toBeNull();
  const code = await codeOf();
  expect(await codeOf()).toBe(code); // from another window
  expect(done(await notices.calendar(who, {})).data.code).toBe(code);
  expect(done(await notices.calendar(anna, {})).data.code).not.toBe(code);
  const replaced = done(await notices.replaceCalendar(who, call({}))).data.code;
  expect(replaced).not.toBe(code);
  expect(await feed(code)).toEqual(nobody);
  expect((await feed(replaced)).ok).toBe(true);
  done(await notices.removeCalendar(who, call({})));
  expect(done(await notices.calendar(who, {})).data.code).toBeNull();
  // Old, never made, badly written: the same answer.
  for (const wrong of [replaced, crypto.randomUUID(), "x", "'; --", `${replaced} `]) expect(await feed(wrong), wrong).toEqual(nobody);
  expect(done(await notices.replaceCalendar(who, call({}))).data.code).toMatch(/^[0-9a-f-]{36}$/); // also without an old one
});

test("the address of an account that was closed does not answer", async () => {
  who = await newPerson();
  const code = await codeOf();
  expect((await feed(code)).ok).toBe(true);
  done(await accounts.close(mario, call({ userId: who.userId, password: PASSWORD })));
  expect(await feed(code)).toEqual(refused("notFound"));
});

test("what the address asks for has to be a game and a language", async () => {
  for (const wrong of [{ games: "", lang: "en" }, { games: "chess", lang: "en" }, { games: "magic", lang: "de" }] as Content[]) {
    expect(await feed(crypto.randomUUID(), wrong)).toMatchObject({ ok: false, error: { code: "invalidInput" } });
  }
});
