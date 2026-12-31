// A file from the first look to the copies in the binder, and back (WU-52, steps 2 and 5 to 10). How a row finds its card is in imports-cards.test.ts.
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { MAX_COLUMNS, MAX_FILE_BYTES, MAX_ROWS } from "@/contracts/imports.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import { fillPictures } from "@/server/images/fill.ts";
import * as imports from "@/server/imports/imports.ts";
import type { Viewer } from "@/server/session.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { make } from "./collections.help.ts";
import { ago, takeBack } from "./copies.help.ts";
import { call, done, newPerson, refused } from "./help.ts";
import { choose, confirm, draftNow, open, page, post, printingOf, rowsIn, told, upload, type Draft } from "./imports.help.ts";
import { expectBack, tablesOf } from "./tables.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

let who: Viewer;
beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));
beforeEach(async () => {
  who = await newPerson();
  vi.mocked(fillPictures).mockClear();
});

const NOBODYS = "999999999" as Draft["draftId"];
const changed = refused("changedMeanwhile");
const missing = refused("undoRefused", { reason: "missing", copies: null, collections: [] });
const secret = () => printingOf("BLCR-EN101", null, { rarity: "Secret Rare" });
const starlight = () => printingOf("BLCR-EN101", null, { rarity: "Starlight Rare" });
/** What a person owns, as "2 MRD-127 it NM". */
const owned = async (viewer = who) =>
  (await sql<{ text: string }>`
    SELECT concat_ws(' ', h.quantity, p.collector_number, h.lang_code, h.condition_code) AS text FROM portfolio.holding h JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE h.user_id = ${viewer.userId} AND h.quantity > 0 ORDER BY 1`.execute(db)).rows.map(({ text }) => text);
const movements = async () =>
  (await sql<{ text: string }>`
    SELECT concat_ws(' ', p.collector_number, m.delta, m.kind, m.occurred_on, m.unit_price, m.currency) AS text FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id)
      JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id) WHERE h.user_id = ${who.userId} ORDER BY m.movement_id`.execute(db)).rows.map(({ text }) => text);
const setColumns = ({ draftId, separator, header, columns, day, kind }: Draft, rest: object = {}) =>
  imports.setColumns(who, call({ draftId, separator, header, fields: columns.map(({ field }) => field), day, kind, ...rest }));
/** What the draft says of the choices: the line and the rarity. */
const choices = async (draft: Draft) => (await rowsIn(who, draft, "choose")).map(({ line, printing }) => [line, printing?.rarity?.name ?? null]);

const FILE = "code;copies\nMRD-127;2\nBLCR-EN101;1\nNOBODY-001;1\nLOB-001;many\nMEW 006/165;3\n";

describe("a new file", () => {
  test("becomes a draft, each row is counted once, and the binder does not change", async () => {
    const before = await tablesOf(who);
    const draft = await open(who, FILE);
    expect(draft).toEqual({
      draftId: expect.any(String), turn: 1, fileName: "cards.csv", separator: ";", header: true, day: who.today, kind: "purchase", currency: "EUR", done: null,
      columns: [{ title: "code", field: "code", values: ["MRD-127", "BLCR-EN101", "NOBODY-001"] }, { title: "copies", field: "quantity", values: ["2", "1", "1"] }],
      counts: { rows: 5, ready: 2, copies: 5, choose: 1, missing: 1, bad: 1, alreadyThere: 0 },
    });
    expect((await rowsIn(who, draft)).map((row) => [row.line, row.state, row.quantity])).toEqual([[2, "ready", 2], [3, "choose", 1], [4, "missing", 1], [5, "bad", 1], [6, "ready", 3]]);
    expect({ ...(await tablesOf(who)), import_draft: [], import_draft_row: [] }).toEqual(before);
    expect(await draftNow(who)).toEqual(draft);
    expect(await (done(await imports.text(who, { draftId: draft.draftId }, post(""))).data as Response).text()).toBe(FILE);
  });

  test("takes the place of the one before", async () => {
    const first = await open(who, FILE);
    const second = await open(who, "MRD-127", { fileName: null });
    expect(second).toMatchObject({ fileName: null, header: false, turn: 1 });
    expect(await draftNow(who)).toEqual(second);
    expect(await imports.rows(who, { draftId: first.draftId })).toEqual(refused("notFound"));
  });

  test("is refused when it is not a list", async () => {
    await open(who, FILE);
    const before = await tablesOf(who);
    const cases: [BodyInit, object][] = [
      [new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), refused("notText")], ["", refused("emptyFile")], [" \r\n\t\n", refused("emptyFile")], [";;;\n;;;", refused("emptyFile")],
      ["MRD-127\n".repeat(MAX_ROWS + 1), refused("tooManyRows", { limit: MAX_ROWS })], ["x;".repeat(MAX_COLUMNS), refused("tooManyColumns", { limit: MAX_COLUMNS })],
      ["x".repeat(MAX_FILE_BYTES + 1), refused("fileTooLarge", { maxBytes: MAX_FILE_BYTES })],
    ];
    for (const [body, answer] of cases) expect(await upload(who, body)).toEqual(answer);
    expect(await upload(who, FILE, { corrects: "999999999" })).toEqual(refused("notFound"));
    expect(await tablesOf(who)).toEqual(before);
  });

  test("with only the names of the columns has no rows, and without a column for the cards nobody can look for them", async () => {
    expect((await open(who, "code;copies\n")).counts).toEqual({ rows: 0, ready: 0, copies: 0, choose: 0, missing: 0, bad: 0, alreadyThere: 0 });
    const draft = await open(who, "MRD-127;2\nLOB-005;1");
    expect(draft).toMatchObject({ header: false, counts: null, columns: [{ title: null, field: null, values: ["MRD-127", "LOB-005"] }, { title: null, field: null }] });
    expect(await rowsIn(who, draft)).toEqual([]);
    expect(done(await setColumns(draft, { fields: ["code", "quantity"] })).data).toMatchObject({ turn: 2, counts: { rows: 2, ready: 2, copies: 3 } });
  });

  test("in pages of sixty, by state", async () => {
    const draft = await open(who, `code;copies\n${Array.from({ length: 130 }, (_, i) => `MRD-127;${i % 2 ? 1 : "x"}`).join("\n")}`);
    expect(await page(who, draft, "all", 3)).toMatchObject({ page: 3, pages: 3, total: 130, items: { length: 10 } });
    expect(await page(who, draft, "bad", 2)).toMatchObject({ page: 2, pages: 2, total: 65, items: { length: 5 } });
    expect((await page(who, draft, "leftOut", 1)).items.every(({ state }) => state === "bad")).toBe(true);
    expect(await page(who, draft, "missing", 9)).toEqual({ items: [], page: 9, pages: 1, total: 0 });
  });
});

describe("the values of the rows", () => {
  test("only a purchase keeps its price, and a price says that it is one", async () => {
    const draft = await open(who, "code;kind;price\nMRD-127;purchase;1\nMRD-127;pack;2\nMRD-127;trade;3\nMRD-127;gift;4\nMRD-127;;5\nMRD-127;;");
    done(await setColumns(draft, { kind: "gift", day: ago(3) }));
    done(await confirm(who, (await draftNow(who))!));
    expect((await movements()).map((text) => text.split(" ").slice(2).join(" "))).toEqual([
      `purchase ${ago(3)} 1.00 EUR`, `pack ${ago(3)}`, `trade ${ago(3)}`, `gift ${ago(3)}`, `purchase ${ago(3)} 5.00 EUR`, `gift ${ago(3)}`,
    ]);
  });

  test("language and condition come from the settings, and the currency is the one of the moment of the file", async () => {
    const dollars: Viewer = { ...who, currency: "USD", settings: { ...who.settings, defaultCardLang: "en", defaultCondition: "EX" } };
    const draft = await open(dollars, "code;price\nMRD-127;10\nMRD-127;3 €\n");
    expect((await rowsIn(who, draft)).map(({ lang, condition, paid }) => [lang, condition, paid])).toEqual([["en", "EX", { amount: "10.00", currency: "USD" }], ["en", "EX", { amount: "3.00", currency: "EUR" }]]);
    expect(done(await setColumns(draft)).data.currency).toBe("USD"); // now the settings say euro
    expect((await rowsIn(who, draft))[0]!.paid).toEqual({ amount: "10.00", currency: "USD" });
    expect((await rowsIn(who, await open(who, "code;Price paid in USD\nMRD-127;10")))[0]!.paid).toEqual({ amount: "10.00", currency: "USD" });
  });

  test("the order of day and month stays when the row that showed it is gone, and starts again with another column or file", async () => {
    const text = "code;date;note\nMRD-127;03/04/2025;05/06/2024\nMRD-127;12/25/2024;";
    const draft = await open(who, text);
    const days = async (now: Draft) => (await rowsIn(who, now)).map(({ day }) => day);
    expect(await days(draft)).toEqual(["2025-03-04", "2024-12-25"]);
    const shorter = await open(who, "code;date;note\nMRD-127;03/04/2025;05/06/2024", { corrects: draft.draftId });
    expect([shorter.turn, await days(shorter)]).toEqual([2, ["2025-03-04"]]);
    expect(await days(done(await setColumns(shorter, { fields: ["code", null, "date"] })).data as Draft)).toEqual(["2024-06-05"]);
    expect(await days(await open(who, "code;date\nMRD-127;03/04/2025"))).toEqual(["2025-04-03"]);
  });
});

describe("the corrections", () => {
  test("a card is chosen, changed, and taken back", async () => {
    const draft = await open(who, FILE);
    const [one, two] = [await secret(), await starlight()];
    const answer = await choose(who, draft, 3, one);
    expect(answer).toMatchObject({ turn: 2, counts: { ready: 3, choose: 0, copies: 6 }, row: { state: "ready", printing: { printingId: one }, doubt: { reason: "many", others: 0 } } });
    expect((await rowsIn(who, draft, "choose"))[0]).toEqual(answer.row);
    expect(await choose(who, draft, 3, two)).toMatchObject({ turn: 3, row: { printing: { printingId: two } } });
    expect(await choose(who, draft, 3, null)).toMatchObject({ turn: 4, counts: { ready: 2, choose: 1 }, row: { state: "choose", printing: null, version: null, versions: [] } });
  });

  test("only among the ones that the row offers", async () => {
    const { draftId } = await open(who, FILE);
    const ask = async (line: number, printingId: string | null) => imports.chooseCard(who, call({ draftId, line, printingId }));
    for (const answer of [await ask(3, await printingOf("MRD-127")), await ask(2, await printingOf("MRD-127")), await ask(2, null), await ask(99, await secret())]) expect(answer).toEqual(changed);
    expect((await draftNow(who))!.turn).toBe(1);
  });

  test("a version that the chosen card does not have is a problem, and goes away with another card", async () => {
    await addCards({ game: "yugioh", code: "TWO", slug: "two-rarities", name: "Two Rarities", released: "2020-01-01", cards: [
      { number: "TWO-EN001", name: "Twin", rarity: "Rare", versions: { first: 1 } }, { number: "TWO-EN001", name: "Twin", rarity: "Ultra Rare", versions: { unlimited: 1 } },
    ] });
    const draft = await open(who, "code;edition;copies\nTWO-EN001;Unlimited;x");
    const [rare, ultra] = [await printingOf("TWO-EN001", null, { rarity: "Rare" }), await printingOf("TWO-EN001", null, { rarity: "Ultra Rare" })];
    const variant = { field: "edition", problem: "variant" };
    const quantity = { field: "quantity", problem: "quantity" };
    expect((await choose(who, draft, 2, rare)).row).toMatchObject({ state: "bad", version: null, problems: [quantity, variant], doubt: { reason: "many" } });
    expect((await choose(who, draft, 2, ultra)).row).toMatchObject({ state: "bad", version: { edition: "unlimited" }, problems: [quantity] });
    expect((await choose(who, draft, 2, null)).row).toMatchObject({ state: "bad", problems: [quantity] });
  });

  test("the choices follow the text of their rows, also with a line less, another column, or another title", async () => {
    const text = "code;copies;note\nMRD-127;1;a\nBLCR-EN101;1;x\nBLCR-EN101;1;y\nBLCR-EN101;2;z";
    const draft = await open(who, text);
    await choose(who, draft, 3, await secret());
    await choose(who, draft, 4, await starlight());
    const corrected = await open(who, text.replace("MRD-127;1;a\n", ""), { corrects: draft.draftId, fileName: null });
    expect(corrected).toMatchObject({ draftId: draft.draftId, turn: 4, fileName: null });
    expect(await choices(corrected)).toEqual([[2, "Secret Rare"], [3, "Starlight Rare"], [4, null]]);
    // the column of the notes is not in use, and still says which row is which
    const shorter = await open(who, "code;copies;note\nBLCR-EN101;1;y\nBLCR-EN101;2;z", { corrects: draft.draftId });
    expect(await choices(shorter)).toEqual([[2, "Starlight Rare"], [3, null]]);
    const titled = await open(who, "code;copies;condition\nBLCR-EN101;1;y\nBLCR-EN101;2;z", { corrects: draft.draftId });
    expect(titled.columns[2]).toMatchObject({ field: "condition" });
    expect((await rowsIn(who, titled))[0]).toMatchObject({ state: "bad", printing: { rarity: { name: "Starlight Rare" } }, problems: [{ field: "condition" }] });
  });

  test("a file without the names of the columns keeps its columns when a card is corrected", async () => {
    const draft = await open(who, "MRD-127;1\nBLCR-EN101;1");
    done(await setColumns(draft, { fields: ["code", "quantity"], kind: "pack", day: ago(9) }));
    await choose(who, draft, 2, await secret());
    const corrected = await open(who, "LOB-005;4;more\nBLCR-EN101;1", { corrects: draft.draftId });
    expect(corrected).toMatchObject({ header: false, kind: "pack", day: ago(9), columns: [{ field: "code" }, { field: "quantity" }, { field: null }], counts: { ready: 2, copies: 5 } });
    expect(await choices(corrected)).toEqual([[2, "Secret Rare"]]);
  });

  test("other columns leave the choices on their lines, and another separator takes them away", async () => {
    const draft = await open(who, FILE);
    await choose(who, draft, 3, await secret());
    const now = done(await setColumns(draft, { fields: ["code", null] })).data as Draft;
    expect([now.counts, await choices(now)]).toEqual([{ rows: 5, ready: 4, copies: 4, choose: 0, missing: 1, bad: 0, alreadyThere: 0 }, [[3, "Secret Rare"]]]);
    const comma = done(await setColumns(now, { separator: ",", header: null, fields: null })).data as Draft;
    expect(comma).toMatchObject({ separator: ",", header: false, columns: [{ field: null }], counts: null });
    const back = done(await setColumns(comma, { separator: ";", header: null, fields: null })).data as Draft;
    expect([back.header, back.counts!.ready, await choices(back)]).toEqual([true, 2, [[3, null]]]);
  });

  test("a day that has not come is refused, and so is a draft that is not there", async () => {
    const draft = await open(who, FILE);
    expect(await setColumns(draft, { day: ago(-1) })).toEqual(refused("futureDate"));
    expect(await setColumns({ ...draft, draftId: NOBODYS })).toEqual(refused("notFound"));
  });

  test("two windows that correct the same draft: the second one is refused", async () => {
    const draft = await open(who, FILE);
    const answers = await Promise.all([setColumns(draft, { kind: "pack" }), setColumns(draft, { kind: "gift" }), upload(who, FILE, { corrects: draft.draftId })]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    for (const answer of answers) if (!answer.ok) expect(answer).toEqual(changed);
    expect((await draftNow(who))!.turn).toBe(2);
  });
});

describe("the yes", () => {
  test("brings in the ready rows as one import, and the undo takes everything back", async () => {
    const { variantId } = await version("MRD-127", "first");
    done(await copies.add(who, call({ variantId, lang: "it", condition: "NM", quantity: 1, kind: "pack" })));
    const draft = await open(who, `${FILE}MRD-127;1\n`);
    await choose(who, draft, 3, await secret());
    const seen = (await draftNow(who))!;
    const before = await tablesOf(who);
    vi.mocked(fillPictures).mockClear();
    const answer = done(await confirm(who, seen));
    expect(answer.data).toEqual({ importId: expect.any(String), rows: 4, copies: 7 });
    expect(await owned()).toEqual(["1 BLCR-EN101 en NM", "3 006 it NM", "4 MRD-127 it NM"]);
    expect(await movements()).toHaveLength(5);
    expect(fillPictures).toHaveBeenCalledOnce();
    expect((await draftNow(who))!.done).toEqual({ importId: answer.data.importId, rows: 4, copies: 7, chosen: 1, leftOut: 2, value: { value: "72.00", priced: 7, unpriced: 0 } });

    done(await takeBack(who, answer.changeId));
    expectBack(await tablesOf(who), before);
    expect(await draftNow(who)).toMatchObject({ done: null, counts: seen.counts }); // back at the preview
    expect(done(await confirm(who, (await draftNow(who))!)).data).toMatchObject({ rows: 4 });
  });

  test("is of the draft that the person has seen", async () => {
    const draft = await open(who, FILE);
    done(await setColumns(draft, { kind: "gift" })); // in another window
    const before = await tablesOf(who);
    expect(await confirm(who, draft)).toEqual(changed);
    expect(await confirm(who, { draftId: NOBODYS, turn: 1 })).toEqual(refused("notFound"));
    expect(await tablesOf(who)).toEqual(before);
    const nothingReady = await open(who, "code\nNOBODY-001");
    expect(await confirm(who, nothingReady)).toEqual(changed);
    expect(await owned()).toEqual([]);
  });

  test("from two windows, or sent twice, makes one import", async () => {
    const draft = await open(who, FILE);
    const answers = await Promise.all([confirm(who, draft), confirm(who, draft)]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(answers.find(({ ok }) => !ok)).toEqual(changed);
    expect(await owned()).toEqual(["2 MRD-127 it NM", "3 006 it NM"]);

    const again = await open(who, FILE);
    const same = call({ draftId: again.draftId, turn: again.turn });
    expect(await imports.confirm(who, same)).toEqual(await imports.confirm(who, same));
    expect(await owned()).toEqual(["4 MRD-127 it NM", "6 006 it NM"]);
  });

  test("leaves nothing when the database refuses one row", async () => {
    const draft = await open(who, FILE);
    const before = await tablesOf(who);
    await asOwner((owner) => owner.query(`
      CREATE FUNCTION portfolio.refuse_three() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'three copies'; END $$;
      CREATE TRIGGER refuse_three BEFORE INSERT ON portfolio.movement FOR EACH ROW WHEN (NEW.delta = 3) EXECUTE FUNCTION portfolio.refuse_three()`));
    expect(await confirm(who, draft)).toEqual(refused("unexpected", { reference: expect.any(String) }));
    await asOwner((owner) => owner.query("DROP FUNCTION portfolio.refuse_three CASCADE"));
    expect(await tablesOf(who)).toEqual(before);
  });

  test("closes the draft for every other window", async () => {
    const draft = await open(who, FILE);
    done(await confirm(who, draft));
    const before = await tablesOf(who);
    const { draftId } = draft;
    for (const answer of [await setColumns(draft), await imports.chooseCard(who, call({ draftId, line: 3, printingId: await secret() })), await upload(who, FILE, { corrects: draftId }), await confirm(who, { draftId, turn: 2 })]) {
      expect(answer).toEqual(changed);
    }
    expect(await tablesOf(who)).toEqual(before);
  });

  test("the same file a second time has all its rows already there", async () => {
    done(await confirm(who, await open(who, FILE)));
    expect((await open(who, FILE)).counts).toMatchObject({ ready: 2, alreadyThere: 2 });
    expect((await open(who, "code;copies\nMRD-127;3\nMRD-127;1\nMEW 006/165;3")).counts).toMatchObject({ ready: 3, alreadyThere: 2 });
  });
});

describe("a catalogue that changes while the draft waits", () => {
  const magic = (slug: string, ...cards: [number: string, retired?: true][]) => addCards({ game: "magic", code: slug, slug, name: slug, released: "2020-01-01", cards: cards.map(([number, retired]) => ({ number, name: `Card of ${slug}`, retired, versions: { normal: 1 } })) });
  const reference = (printingId: string, id: string) =>
    asOwner((owner) => owner.query("INSERT INTO catalog.printing_ref (source_id, external_id, printing_id) SELECT source_id, $1, $2 FROM ingest.source WHERE code = 'scryfall'", [id, printingId]));

  test("a version that is gone: the first yes is refused, and the second one brings in the others", async () => {
    await magic("gone", ["1"], ["2"]);
    const draft = await open(who, "set;number\ngone;1\ngone;2");
    const { variantId } = await version("gone 1");
    await asOwner(async (owner) => {
      await owner.query("DELETE FROM market.price_current WHERE variant_id = $1", [variantId]);
      await owner.query("DELETE FROM catalog.printing_variant WHERE variant_id = $1", [variantId]);
    });
    expect(await confirm(who, draft)).toEqual(changed);
    expect(await owned()).toEqual([]);
    const now = (await draftNow(who))!;
    expect([now.turn, now.counts]).toMatchObject([2, { ready: 1, missing: 1 }]);
    expect(done(await confirm(who, now)).data).toMatchObject({ rows: 1 });
    expect(await owned()).toEqual(["1 2 it NM"]);
  });

  test("two cards that become one: the copies go to the one that stays, also when they were chosen by hand", async () => {
    await magic("join", ["1"], ["2"]);
    const [from, to] = [await printingOf("join 1"), await printingOf("join 2")];
    await reference(from, "from");
    await reference(to, "to");
    const draft = await open(who, "set;number;name\njoin;1;Card of join\njoin;;Card of join");
    await choose(who, draft, 3, from);
    // As src/jobs/catalogue/merge.ts leaves them
    await asOwner(async (owner) => {
      await owner.query("UPDATE catalog.printing_ref SET printing_id = $2 WHERE printing_id = $1", [from, to]);
      await owner.query("UPDATE catalog.printing SET retired_on = current_date WHERE printing_id = $1", [from]);
    });
    expect(await confirm(who, (await draftNow(who))!)).toEqual(changed);
    const now = (await draftNow(who))!;
    expect((await rowsIn(who, now)).map(told)).toEqual(["code: JOIN 2 null", "ready: JOIN Card of join 2"]); // the file has the number of the one that went away
    await choose(who, now, 2, to);
    done(await confirm(who, (await draftNow(who))!));
    expect(await owned()).toEqual(["2 2 it NM"]);
  });

  test("a card that the source has withdrawn, and nothing else fits, comes in with the first yes", async () => {
    const draft = await open(who, "code\nNECH-EN099\nMRD-127");
    expect(done(await confirm(who, draft)).data).toMatchObject({ rows: 2 });
    expect(await owned()).toEqual(["1 MRD-127 it NM", "1 NECH-EN099 en NM"]);
  });
});

describe("the undo of the yes", () => {
  const imported = async () => {
    const { data, changeId } = done(await confirm(who, await open(who, "code;copies\nMRD-127;2\nMEW 006/165;3")));
    const { rows } = await sql<{ id: string }>`SELECT holding_id::text AS id FROM portfolio.holding WHERE user_id = ${who.userId} ORDER BY quantity`.execute(db);
    return { ...data, changeId: changeId!, holdings: rows.map(({ id }) => id) };
  };
  async function expectRefused(changeId: string, answer: object) {
    const before = await tablesOf(who);
    expect(await takeBack(who, changeId)).toEqual(answer);
    expect(await tablesOf(who)).toEqual(before);
  }

  test("is refused as a whole when some copies went away", async () => {
    const { changeId, holdings: [two, three] } = await imported();
    const sale = done(await copies.remove(who, call({ holdingId: three!, quantity: 2, kind: "sale" })));
    done(await copies.remove(who, call({ holdingId: two!, quantity: 1, kind: "sale" })));
    await expectRefused(changeId, refused("undoRefused", { reason: "copiesGone", copies: 3, collections: [] }));
    done(await takeBack(who, sale.changeId));
    await expectRefused(changeId, refused("undoRefused", { reason: "copiesGone", copies: 1, collections: [] }));
  });

  test("is refused as a whole when some copies are in a collection", async () => {
    const { changeId, holdings: [two, three] } = await imported();
    const collectionId = await make(who, "Mine");
    done(await collections.putIn(who, call({ collectionId, cards: [{ holdingId: two!, quantity: 1 }, { holdingId: three!, quantity: 3 }] })));
    await expectRefused(changeId, refused("undoRefused", { reason: "copiesAssigned", copies: 4, collections: [{ collectionId, name: "Mine" }] }));
  });

  test("finds nothing when the history has cancelled the import, which opens the draft again", async () => {
    const { changeId, importId } = await imported();
    const cancelled = done(await copies.cancelImport(who, call({ importId })));
    expect((await draftNow(who))!.done).toBeNull();
    await expectRefused(changeId, missing);
    done(await takeBack(who, cancelled.changeId));
    expect((await draftNow(who))!.done).toMatchObject({ importId, rows: 2 });
    done(await takeBack(who, changeId));
    expect(await owned()).toEqual([]);
  });

  test("an import that comes back does not close a draft that is different by now, and the undo works without the draft", async () => {
    const { changeId, importId } = await imported();
    const cancelled = done(await copies.cancelImport(who, call({ importId })));
    const draft = (await draftNow(who))!;
    done(await setColumns(draft, { kind: "pack" }));
    done(await takeBack(who, cancelled.changeId));
    expect((await draftNow(who))!.done).toBeNull();
    done(await imports.discard(who, call({ draftId: draft.draftId })));
    expect(await draftNow(who)).toBeNull();
    done(await takeBack(who, changeId));
    expect(await owned()).toEqual([]);
  });
});

describe("the rows that were left out", () => {
  const openLeftOut = ({ draftId }: Draft) => imports.openLeftOut(who, call({ draftId }));

  test("become a draft of their own, which can be corrected and imported", async () => {
    const draft = await open(who, `${FILE}"NOBODY ""2""";"1;5"\n`);
    done(await setColumns(draft, { kind: "gift", day: ago(5) }));
    done(await confirm(who, (await draftNow(who))!));
    done(await openLeftOut(draft));
    const left = (await draftNow(who))!;
    expect(left).toMatchObject({ draftId: draft.draftId, turn: 4, done: null, kind: "gift", day: ago(5), fileName: "cards.csv", counts: { rows: 4, ready: 0, choose: 1, missing: 2, bad: 1 } });
    const text = await (done(await imports.text(who, { draftId: draft.draftId }, post(""))).data as Response).text();
    expect(text).toBe('code;copies\r\nBLCR-EN101;1\r\nNOBODY-001;1\r\nLOB-001;many\r\n"NOBODY ""2""";"1;5"\r\n');
    const corrected = await open(who, text.replace("many", "2"), { corrects: draft.draftId });
    done(await confirm(who, corrected));
    expect(await owned()).toEqual(["2 LOB-001 it NM", "2 MRD-127 it NM", "3 006 it NM"]);
  });

  test("without the names of the columns no card is lost, and none comes in twice", async () => {
    const draft = await open(who, "MRD-127;2\nLOB-001;many");
    done(await setColumns(draft, { fields: ["code", "quantity"] }));
    done(await confirm(who, (await draftNow(who))!));
    done(await openLeftOut(draft));
    expect(await draftNow(who)).toMatchObject({ header: false, columns: [{ field: "code", values: ["LOB-001"] }, { field: "quantity" }], counts: { rows: 1, bad: 1 } });
  });

  test("of a file with American dates keep their days", async () => {
    const draft = await open(who, "code;date\nMRD-127;12/25/2024\nBLCR-EN101;03/04/2025");
    done(await confirm(who, draft));
    done(await openLeftOut(draft));
    expect((await rowsIn(who, draft)).map(({ day }) => day)).toEqual(["2025-03-04"]);
  });

  test("are there only after a yes that has left some", async () => {
    const draft = await open(who, "code\nMRD-127");
    expect(await openLeftOut(draft)).toEqual(changed);
    expect(await openLeftOut({ ...draft, draftId: NOBODYS })).toEqual(refused("notFound"));
    done(await confirm(who, draft));
    expect(await openLeftOut(draft)).toEqual(changed);
  });
});

test("a draft is thrown away once, and what was imported stays", async () => {
  const draft = await open(who, FILE);
  done(await confirm(who, draft));
  const discard = () => imports.discard(who, call({ draftId: draft.draftId }));
  done(await discard());
  expect(await discard()).toEqual(refused("notFound"));
  expect(await draftNow(who)).toBeNull();
  expect(await owned()).toHaveLength(2);
});
