// The two files with everything that a person has saved (WU-52, step 11).
import { beforeAll, describe, expect, test, vi } from "vitest";
import { TEXTS } from "@/i18n/texts.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import { LEFT_OUT, SECTIONS } from "@/server/exports/everything-file.ts";
import * as files from "@/server/exports/exports.ts";
import { rowsOf } from "@/server/imports/text.ts";
import type { Viewer } from "@/server/session.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { make, put } from "./collections.help.ts";
import { add, ago } from "./copies.help.ts";
import { call, done, forget, mario, newPerson, own, person, refused } from "./help.ts";
import { addHardCards, confirm, open } from "./imports.help.ts";
import { completePerson, tablesOf } from "./tables.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await addHardCards();
});

type Which = "everything" | "cards";
const ask = (who: Viewer, which: Which = "cards", signal?: AbortSignal) => files[which](who, {}, new Request("http://localhost/api/export", { signal: signal ?? null }));
const answerOf = async (...asked: Parameters<typeof ask>) => done(await ask(...asked)).data as Response;
const textOf = async (...asked: Parameters<typeof ask>) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(await (await answerOf(...asked)).arrayBuffer());
const italian = (who: Viewer): Viewer => ({ ...who, language: "it" });

// ---------- everything ----------

describe("the file with everything", () => {
  type Section = Record<string, unknown>[];
  const read = async (who: Viewer) => JSON.parse(await textOf(who, "everything")) as Record<string, Section>;

  test("every table of a person is in the file, or in the list of the ones that are left out with the reason", async () => {
    const { rows } = await sql<{ name: string }>`SELECT relname AS name FROM pg_class WHERE relnamespace = 'portfolio'::regnamespace AND relkind IN ('r', 'p') ORDER BY 1`.execute(db);
    expect([...SECTIONS.map(({ table }) => table), ...Object.keys(LEFT_OUT)].sort()).toEqual(rows.map(({ name }) => name));
    expect(new Set(SECTIONS.map(({ section }) => section)).size).toBe(SECTIONS.length);
  });

  test("has every row of the person, and nothing of anybody else", async () => {
    const who = await completePerson();
    const [file, tables] = [await read(who), await tablesOf(who)];
    for (const { table, section } of SECTIONS) expect(file[section], section).toHaveLength(tables[table]!.length);
    expect(file.copies!.map(({ holdingId }) => holdingId).sort()).toEqual(tables.holding!.map(({ holding_id }) => holding_id).sort());
    expect(file.movements!.map(({ movementId }) => movementId).sort()).toEqual(tables.movement!.map(({ movement_id }) => movement_id).sort());
    expect(file).toMatchObject({ app: "CardCollector", version: 1, exportedOn: who.today, language: "en", account: [{ userName: who.userName }] });
  });

  test("says what each card is, the currency of each amount, and nothing that opens the calendar", async () => {
    const who = await completePerson();
    const text = await textOf(italian(who), "everything");
    const file = JSON.parse(text) as Record<string, Section>;
    expect(file.copies![0]).toMatchObject({ game: "yugioh", set: "LOB", setName: "La Leggenda del Drago Bianco Occhi Blu", number: "LOB-005", name: "Mago Nero", rarity: "Ultra Rare", finish: "normal", edition: "first", language: "it", condition: "NM", price: { amount: "350.00", currency: "EUR" } });
    expect(file.movements![0]).toMatchObject({ copies: 2, kind: "purchase", price: { amount: "30.00", currency: "EUR" } });
    expect(file.movements!.some(({ price }) => price === null)).toBe(true);
    const [user] = (await tablesOf(who)).app_user!;
    expect(user!.calendar_token).toEqual(expect.any(String));
    expect(text).not.toContain(user!.calendar_token as string);
  });

  test("of a person with nothing has every section, empty", async () => {
    const { account, ...file } = await read(await newPerson());
    expect(account).toHaveLength(1);
    for (const { section } of SECTIONS.slice(1)) expect(file[section]).toEqual([]);
  });

  test("has the headers of a file to save", async () => {
    const [json, csv] = [await answerOf(mario, "everything"), await answerOf(await newPerson(), "cards")];
    expect(Object.fromEntries(json.headers)).toEqual({ "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="cardcollector-${mario.today}.json"` });
    expect(Object.fromEntries(csv.headers)).toEqual({ "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="cardcollector-${mario.today}.csv"` });
    await Promise.all([json.body!.cancel(), csv.body!.cancel()]);
  });
});

// ---------- the cards ----------

/** The rows by the keys of their titles. */
async function cards(who: Viewer) {
  const text = await textOf(who);
  const { language } = who;
  expect(text.startsWith("\uFEFF")).toBe(true);
  const [titles, ...rows] = [...rowsOf(text.slice(1), language === "it" ? ";" : ",")];
  const keys = Object.keys(TEXTS[language].exportFile.columns) as (keyof typeof TEXTS.en.exportFile.columns)[];
  expect(titles!.cells).toEqual(keys.map((key) => TEXTS[language].exportFile.columns[key].replace("{currency}", who.currency)));
  return rows.map(({ cells }) => Object.fromEntries(keys.map((key, i) => [key, cells[i]!])) as Record<(typeof keys)[number], string>);
}
/** What counts of the copies of a person: the kind, how many, and what was paid for the ones with a price. */
const binder = async (who: Viewer) =>
  (await sql<{ text: string }>`
    SELECT concat_ws(' ', h.variant_id, h.lang_code, h.condition_code, h.quantity, (SELECT string_agg(m.delta || ' at ' || m.unit_price || ' ' || m.currency, ', ' ORDER BY m.unit_price) FROM portfolio.movement m WHERE m.holding_id = h.holding_id AND m.unit_price IS NOT NULL)) AS text
      FROM portfolio.holding h WHERE h.user_id = ${who.userId} AND h.quantity > 0 ORDER BY 1`.execute(db)).rows.map(({ text }) => text);

describe("the file for a spreadsheet", () => {
  test("one row for each kind of copy, in the words of the language", async () => {
    const who = await newPerson();
    const { holdingId } = await add(who, (await version("LOB-005", "first")).variantId, { quantity: 3, kind: "purchase", price: { amount: "10.50", currency: "EUR" }, day: ago(30) });
    await put(who, await make(who, "Old cards"), [holdingId, 2]);
    await add(who, (await version("SVP SWSH020", "holo set-logo|cosmos")).variantId, { lang: "en", condition: "EX" });
    const [pikachu, magician] = (await cards(italian(who))).sort((a, b) => a.game.localeCompare(b.game));
    expect(magician).toEqual({
      game: "Yu-Gi-Oh!", setCode: "LOB", set: "La Leggenda del Drago Bianco Occhi Blu", number: "LOB-005", name: "Dark Magician", nameIt: "Mago Nero", rarity: "Ultra Rare", finish: "Normale", edition: "1ª edizione",
      detail: "", language: "IT", condition: "NM", quantity: "3", free: "1", price: "350,00", paid: "10,50", added: ago(30), collections: "Old cards (2)", place: "", placeNote: "",
    });
    const { "set-logo": logo, cosmos } = TEXTS.it.common.stamp;
    expect(pikachu).toMatchObject({ number: "SWSH020", nameIt: "", edition: "", detail: `${logo} ${cosmos}`, language: "EN", condition: "EX", paid: "", collections: "" });
    expect((await cards(who)).find(({ setCode }) => setCode === "LOB")).toMatchObject({ set: "Legend of Blue Eyes White Dragon", finish: "Normal", edition: "1st Edition", price: "350.00", paid: "10.50" });
  });

  test("two rows when only some copies have a price: the collections are in the first, and the free copies are counted once", async () => {
    const who = await newPerson();
    const { variantId } = await version("LOB-005", "first");
    const { holdingId } = await add(who, variantId, { quantity: 2, kind: "purchase", price: { amount: "10.00", currency: "EUR" } });
    await add(who, variantId, { quantity: 3 });
    const rows = async () => (await cards(who)).map(({ quantity, paid, free, collections }) => [quantity, paid, free, collections]);
    expect(await rows()).toEqual([["2", "10.00", "2", ""], ["3", "", "3", ""]]);
    const collection = await make(who, "Mine");
    await put(who, collection, [holdingId, 1]);
    expect(await rows()).toEqual([["2", "10.00", "1", "Mine (1)"], ["3", "", "3", ""]]);
    await put(who, collection, [holdingId, 3]);
    expect(await rows()).toEqual([["2", "10.00", "0", "Mine (4)"], ["3", "", "1", ""]]);
  });

  test("the place is only of the free copies, and a text like a formula is a text", async () => {
    const who = await newPerson();
    const [one, two] = [await own(who, (await version("LOB-005", "first")).variantId), await own(who, (await version("MRD-127", "first")).variantId)];
    const { rows: [place] } = await sql<{ id: string }>`INSERT INTO portfolio.place (user_id, name, kind) VALUES (${who.userId}, '=1+1', 'box') RETURNING place_id::text AS id`.execute(db);
    await sql`UPDATE portfolio.holding SET place_id = ${place!.id}, place_note = ${'-2 "left", row; 3\n@home'} WHERE user_id = ${who.userId}`.execute(db);
    await put(who, await make(who, "+cards"), one);
    const rows = Object.fromEntries((await cards(who)).map((row) => [row.number, [row.place, row.placeNote, row.collections]]));
    expect(rows).toEqual({ "LOB-005": ["", "", "'+cards (1)"], "MRD-127": ["'=1+1", `'-2 "left", row; 3\n@home`, ""] });
    expect(two).toBeTruthy();
  });

  test.each([["en", "EUR"], ["it", "EUR"], ["en", "USD"], ["it", "USD"]] as const)("comes back as the same copies with the same prices, in %s and %s", async (language, currency) => {
    // a rate of today, so the dollars go and come back
    const [from, to]: Viewer[] = [await newPerson(), await newPerson()].map((who) => ({ ...who, language, currency }));
    await addCards({ game: "magic", code: "old", slug: `old-${language}-${currency}`, name: `Old ${language} ${currency}`, released: "1995-01-01", cards: [{ number: "=7", name: "-Formula-", rarity: "Rare", versions: { normal: 1 } }] });
    const kinds: [code: string, words: string | null, which?: { rarity?: string; name?: string }][] = [
      ["LOB-005", "first"], ["LOB-005", "unlimited"], ["LOB-EN005", null], ["LOB-E003", "first"], ["RA05-EN057", null, { rarity: "Secret Rare" }], ["BLCR-EN015", null, { name: "Awakening of the Crystal Ultimates" }], ["NECH-EN099", null], ["SR03-ENTKN", null],
      ["DB18", null], ["DB18-EN001", null], ["BS 4", "holo first 1999-2000-copyright"], ["MEW 037", "reverse masterball"], ["MEW 151", "holo jumbo"], ["LOR:TG TG01", null], ["SVP SWSH020", "holo staff+worlds-2019"], ["SVP SWSH020", "holo jumbo"],
      ["JTG 030", "holo"], ["JTG 030", "holo jumbo"], ["JTG 030", "holo set-logo|cosmos"], ["plst KHM-380", null], ["khm 380", null], ["plst MRD-90", null], ["7ed 35★", null], ["fin 116", "etched"], ["khm 12a", "foil"], ["mrd 126", null], ["MRD-126", "first"],
    ];
    for (const [i, [code, words, which]] of kinds.entries()) {
      const { variantId } = await version(code, words, which);
      await add(from!, variantId, { quantity: 1 + (i % 3), lang: i % 2 ? "en" : "it", condition: i % 5 ? "NM" : "PL", ...(i % 4 !== 0 && { kind: "purchase", price: { amount: `${i}.25`, currency }, day: ago(i) }) });
    }
    const { variantId } = await version("LOB-010");
    await add(from!, variantId, { quantity: 2, kind: "purchase", price: { amount: "10.00", currency } });
    await add(from!, variantId, { quantity: 3 });

    const draft = await open(to!, await textOf(from!));
    expect(draft).toMatchObject({ separator: language === "it" ? ";" : ",", header: true, counts: { rows: kinds.length + 2, ready: kinds.length + 2 } });
    done(await confirm(to!, draft));
    expect(await binder(to!)).toEqual(await binder(from!));
  });
});

// ---------- how it ends ----------

describe("a download", () => {
  /** Enough cards for more than one part. */
  let large: Viewer;
  beforeAll(async () => {
    await addCards({ game: "magic", code: "big", slug: "big", name: "Big", released: "2020-01-01", cards: Array.from({ length: 1_200 }, (_, i) => ({ number: `${i + 1}`, name: "Swamp", versions: { normal: 1 } })) });
    large = (await person(1_200)).who;
  }, 60_000);
  const open = async () => (await sql<{ n: number }>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%'`.execute(db)).rows[0]!.n;
  const others = async () => done(await files.summary(mario, {}));

  test("has all the parts", async () => {
    expect(await cards(large)).toHaveLength(1_200);
    expect((JSON.parse(await textOf(large, "everything")) as { copies: unknown[] }).copies).toHaveLength(1_200);
    expect(await open()).toBe(0);
  });

  test("that is left in the middle, before its first byte, or before the answer, leaves nothing open: the next one starts at once", async () => {
    for (let i = 0; i < 10; i++) {
      const reader = (await answerOf(large)).body!.getReader();
      await reader.read();
      await reader.cancel();

      const leaving = new AbortController();
      await answerOf(large, "cards", leaving.signal); // Next.js never opens the stream of who has already left
      leaving.abort();
      const gone = AbortSignal.abort();
      expect(await ask(large, "everything", gone)).toEqual(refused("busy")); // nobody hears it
      await others();
    }
    expect(await cards(large)).toHaveLength(1_200);
    expect(await open()).toBe(0);
  });

  test("is one at a time for each person, and three in all: the others hear it, and every other page answers", async () => {
    const people = [large, ...(await Promise.all(Array.from({ length: 9 }, async () => (await person(1)).who)))];
    const first = await answerOf(large);
    expect(await ask(large, "everything")).toEqual(refused("busy"));
    await first.body!.cancel();

    const answers = await Promise.all(people.map((who) => ask(who)));
    const going = answers.flatMap((answer) => (answer.ok ? [answer.data as Response] : []));
    expect(going).toHaveLength(3);
    expect(answers.filter(({ ok }) => !ok)).toEqual(Array(7).fill(refused("busy")));
    await Promise.all(Array.from({ length: 20 }, others));
    const waiting = people[answers.findIndex(({ ok }) => !ok)]!;
    await going[0]!.body!.cancel();
    const next = await answerOf(waiting);
    await Promise.all([...going.slice(1), next].map((response) => response.body!.cancel()));
    expect(await open()).toBe(0);
  });

  test("that the database stops is cut, so nobody saves half a file, and the app goes on", async () => {
    const response = await answerOf(large);
    const reader = response.body!.getReader();
    await reader.read();
    await asOwner((owner) => owner.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND state = 'idle in transaction'"));
    await new Promise((later) => setTimeout(later, 100));
    await expect((async () => { while (!(await reader.read()).done); })()).rejects.toThrow();
    expect(await cards(large)).toHaveLength(1_200);
    await others();
  });

  test("that nobody reads for five minutes is cut, and gives its connection back", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const response = await answerOf(large);
    await new Promise((later) => setImmediate(later)); // the first part is there
    expect(await open()).toBe(1);
    vi.advanceTimersByTime(5 * 60_000);
    vi.useRealTimers();
    await vi.waitFor(async () => expect(await open()).toBe(0));
    await expect(response.text()).rejects.toThrow();
  });

  test("is of one moment: what changes meanwhile is not in it", async () => {
    const { who, holdings } = await person(2);
    const response = await answerOf(who, "everything");
    done(await copies.remove(who, call({ holdingId: holdings[0]!, quantity: 1, kind: "sale" })));
    const { copies: kinds, movements } = JSON.parse(await response.text()) as { copies: { quantity: number }[]; movements: unknown[] };
    expect([kinds.map(({ quantity }) => quantity), movements.length]).toEqual([[2, 2], 2]);
  });
});

test("the summary counts what the file would have", async () => {
  const who = await newPerson();
  expect(done(await files.summary(who, {})).data).toEqual({ nothing: true, copies: 0, kindsOfCopy: 0 });
  await own(who, (await version("LOB-005", "first")).variantId, 3);
  await own(who, (await version("MRD-127", "first")).variantId, 1);
  expect(done(await files.summary(who, {})).data).toEqual({ nothing: false, copies: 4, kindsOfCopy: 2 });
  await forget(who);
});
