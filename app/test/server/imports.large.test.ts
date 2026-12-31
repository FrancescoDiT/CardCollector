// How long the import of 20,000 rows and the export of 10,000 kinds of copy take, on the large database. The limits of a reading and of a change are in "Speed" of
// 01-architecture.md. The ones of the file, of the yes and of the two downloads are far over what they take, so a busy computer passes and a plan gone wrong does not.
import { beforeAll, expect, test, vi } from "vitest";
import { MAX_ROWS } from "@/contracts/imports.ts";
import * as cards from "@/server/cards/cards.ts";
import { db, sql } from "@/server/db.ts";
import * as files from "@/server/exports/exports.ts";
import * as imports from "@/server/imports/imports.ts";
import { toLine } from "@/server/imports/text.ts";
import type { Viewer } from "@/server/session.ts";
import { add, takeBack } from "./copies.help.ts";
import { call, done, mario, newPerson } from "./help.ts";
import { choose, confirm, draftNow, open, page, type Draft } from "./imports.help.ts";
import { expectBack, tablesOf, type Tables } from "./tables.ts";
import { once, quick } from "./times.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

const [READING, WRITING] = [200, 100];

let who: Viewer;
/** Cards of the three games, by code or by name, with an error here and there. */
let rows: string[];
let draft: Draft;
let before: Tables;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { rows: some } = await sql<{ code: string | null; number: string; name: string; rarity: string | null; n: number }>`
    SELECT s.code, p.collector_number AS number, c.name, r.name AS rarity, row_number() OVER (ORDER BY md5(p.printing_id::text))::int AS n
      FROM catalog.printing p JOIN catalog.card_set s USING (set_id) JOIN catalog.card c USING (card_id) LEFT JOIN catalog.rarity r USING (rarity_id) ORDER BY n LIMIT ${MAX_ROWS}`.execute(db);
  rows = some.map(({ code, number, name, rarity, n }) => {
    if (n % 100 === 0) return toLine(["", `Nobody ${n}`, "", "", "1", ""], ";");
    if (n % 10 === 0) return toLine(["", "", name, "", "1", ""], ";"); // by the name alone, so it is often a doubt
    return toLine([code ?? "", number, name, rarity ?? "", String(1 + (n % 3)), n % 97 === 0 ? "cheap" : "1.50"], ";");
  });
  // Twelve cards by hand on the same connections: PostgreSQL then remembers how to read tables with a few rows of this person
  who = await newPerson();
  const { rows: first } = await sql<{ id: string }>`SELECT variant_id::text AS id FROM catalog.printing_variant ORDER BY variant_id LIMIT 12`.execute(db);
  for (const { id } of first) await add(who, id);
}, 120_000);

const file = (n: number) => ["set;number;name;rarity;copies;price paid\n", ...rows.slice(0, n)].join("");

test("a file of 1,000 rows, and one of 20,000", async () => {
  expect((await once(10_000, "1,000 rows", () => open(who, file(1_000)))).counts!.rows).toBe(1_000);
  draft = await once(30_000, "20,000 rows", () => open(who, file(MAX_ROWS)));
  const { rows: all, ready, choose: asked, missing, bad } = draft.counts!;
  expect([all, ready + asked + missing + bad]).toEqual([MAX_ROWS, MAX_ROWS]);
  expect(ready).toBeGreaterThan(MAX_ROWS / 2);
  expect(asked).toBeGreaterThan(100);
});

test("the pages, the counts and a choice", async () => {
  await quick(READING, "the draft with its counts", () => draftNow(who));
  await quick(READING, "the first page", () => page(who, draft));
  await quick(READING, "a page in the middle", (i) => page(who, draft, "all", 150 + i));
  await quick(READING, "a page to choose from", (i) => page(who, draft, "choose", 1 + i));
  const { items } = await page(who, draft, "choose");
  await quick(WRITING, "a choice", (i) => choose(who, draft, items[i]!.line, items[i]!.doubt!.cards[0]!.printingId));
});

test("the yes and its undo", async () => {
  draft = (await draftNow(who))!;
  before = await tablesOf(who);
  const { data, changeId } = await once(30_000, "the yes", async () => done(await confirm(who, draft)));
  expect(data.rows).toBe(draft.counts!.ready);
  await quick(READING, "the list of the cards right after", async () => done(await cards.list(who, { filters: {} })));
  await once(30_000, "the undo", async () => done(await takeBack(who, changeId)));
  expectBack(await tablesOf(who), before);
}, 180_000);

test("other columns, and the text corrected", async () => {
  const now = (await draftNow(who))!;
  const again = await once(30_000, "other columns", async () => done(await imports.setColumns(who, call({ draftId: now.draftId, separator: ";", header: true, fields: now.columns.map(({ field }) => field), day: now.day, kind: "pack" }))).data);
  expect(again.counts).toEqual(now.counts); // also the nine choices
  const shorter = await once(30_000, "a line less", () => open(who, file(MAX_ROWS).replace(rows[1]!, ""), { corrects: now.draftId }));
  expect(shorter.counts!.rows).toBe(MAX_ROWS - 1);
}, 180_000);

test("the two files, and the one of the cards read back", async () => {
  const text = async (which: "everything" | "cards") => (done(await files[which](mario, {}, new Request("http://localhost/"))).data as Response).text();
  const first = async (which: "everything" | "cards") => (done(await files[which](mario, {}, new Request("http://localhost/"))).data as Response).body!.cancel();
  await quick(1_000, "the first part of the JSON", () => first("everything"));
  await quick(1_000, "the first part of the CSV", () => first("cards"));
  await once(15_000, "the JSON", () => text("everything"));
  const csv = await once(15_000, "the CSV", () => text("cards"));
  const summary = await once(READING, "the summary", async () => done(await files.summary(mario, {})).data);
  const other = await newPerson();
  const back = await once(30_000, "the CSV read back", () => open(other, csv));
  expect(back.counts!.rows).toBeGreaterThanOrEqual(summary.kindsOfCopy);
  expect(back.counts).toMatchObject({ copies: summary.copies, choose: 0, missing: 0, bad: 0 });
}, 180_000);
