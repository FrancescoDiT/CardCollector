// The panel of the deleted users: who can open it, that it shows what the normal pages would show, and the two ways out of it (WU-53).
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PAGE_SIZE } from "@/contracts/values.ts";
import * as accounts from "@/server/accounts/accounts.ts";
import * as cards from "@/server/cards/cards.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import { headOf, nameOf } from "@/server/deleted-users/accounts.ts";
import * as panel from "@/server/deleted-users/deleted-users.ts";
import * as files from "@/server/exports/exports.ts";
import { writeSetNotices } from "@/server/notices/write.ts";
import type { Viewer } from "@/server/session.ts";
import { deletedAccount } from "@/server/subject.ts";
import { PASSWORD } from "../database/people.ts";
import { manyKinds } from "./cards.help.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { make } from "./collections.help.ts";
import { ago, file } from "./copies.help.ts";
import { anna, call, close, done, gone, mario, newPerson, own, refused } from "./help.ts";
import { completePerson, tablesOf } from "./tables.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

const notFound = refused("notFound");
let folder: string;
let log = vi.spyOn(console, "log");
beforeAll(async () => {
  process.env.DATA_DIR = await mkdtemp(join(tmpdir(), "deleted-"));
  folder = join(process.env.DATA_DIR, "photos");
  await mkdir(join(folder, "small"), { recursive: true });
});
afterAll(() => rm(process.env.DATA_DIR!, { recursive: true }));
beforeEach(() => void (log = vi.spyOn(console, "log").mockImplementation(() => {})));

/** Somebody with something in every table, who has closed the account. */
async function closed() {
  const who = await completePerson();
  await close(who);
  return who;
}
const idOf = ({ userId }: Viewer) => ({ userId });
const photosOf = async (who: Viewer) => (await tablesOf(who)).holding_photo!.map((row) => ({ photoId: String(row.photo_id), name: row.file_name as string })).sort((a, b) => Number(a.photoId) - Number(b.photoId));
/** The files of the photos, which test/database/people.ts does not make. */
async function writePhotos(who: Viewer) {
  const photos = await photosOf(who);
  for (const [i, { name }] of photos.entries()) {
    const bytes = await sharp({ create: { width: 900 + i, height: 600, channels: 3, background: "#2f4d7d" } }).jpeg().toBuffer();
    for (const path of [[], ["small"]]) await writeFile(join(folder, ...path, name), bytes);
  }
  return photos;
}
const namesIn = async (...path: string[]) => (await readdir(join(folder, ...path))).filter((name) => name.endsWith(".jpg")).sort();

type Input = { userId: string };
const GET = () => new Request("http://localhost/api/deleted-users");
const filesOf = (by: Viewer) => ({
  photo: (input: Input & { photoId: string; size?: "small" | "large" }) => panel.photo(by, { size: "large", ...input }, GET()),
  exportAll: (input: Input) => panel.exportAll(by, input, GET()),
  exportCards: (input: Input) => panel.exportCards(by, input, GET()),
});
/** Everything that only looks at one account. */
const looks = (by: Viewer, input: Input & { photoId: string }): Record<string, () => Promise<{ ok: boolean }>> => {
  const { photoId: _, ...user } = input;
  return {
    user: () => panel.user(by, user), cards: () => panel.cards(by, user), collections: () => panel.collections(by, user), customSets: () => panel.customSets(by, user),
    movements: () => panel.movements(by, user), photo: () => filesOf(by).photo(input), exportAll: () => filesOf(by).exportAll(user), exportCards: () => filesOf(by).exportCards(user),
  };
};
const everything = (by: Viewer, input: Input & { photoId: string }) => ({
  ...looks(by, input),
  reactivate: () => panel.reactivate(by, call({ userId: input.userId })),
  erase: () => panel.erase(by, call({ userId: input.userId, password: PASSWORD })),
});
const triesOf = async ({ userId }: Viewer) => (await sql<{ tries: number }>`SELECT failed_attempts AS tries FROM auth.credential WHERE user_id = ${userId}`.execute(db)).rows[0]!.tries;

// ---------- who can open it ----------

describe("the panel is only for the administrator, and only about deleted accounts", () => {
  test("every operation, for every other person and for every other id, answers as for something that does not exist", async () => {
    const who = await closed();
    const { photoId } = (await writePhotos(who))[0]!;
    const hers = (await writePhotos(anna))[0]!.photoId;
    expect(Object.keys(everything(mario, { userId: who.userId, photoId })).sort()).toEqual(Object.keys(panel).filter((name) => name !== "list").sort());

    const before = await tablesOf(who);
    for (const [name, ask] of Object.entries(looks(mario, { userId: who.userId, photoId }))) {
      const answer = (await ask()) as { ok: boolean; data?: unknown };
      expect(answer, name).toMatchObject({ ok: true });
      if (answer.data instanceof Response) await answer.data.arrayBuffer();
    }
    for (const userId of [anna.userId, mario.userId, "999999999"]) {
      for (const [name, ask] of Object.entries(everything(mario, { userId, photoId: userId === anna.userId ? hers : photoId }))) expect(await ask(), `${name} of ${userId}`).toEqual(notFound);
    }
    // The table says the role, whatever the program thinks
    for (const by of [anna, { ...anna, administrator: true }]) {
      expect(await panel.list(by, {})).toEqual(notFound);
      for (const userId of [who.userId, anna.userId, mario.userId, "999999999"]) {
        for (const [name, ask] of Object.entries(everything(by, { userId, photoId }))) expect(await ask(), `${name} of ${userId}`).toEqual(notFound);
      }
    }
    // And who was deleted cannot come back alone
    const { reactivate, ...others } = everything({ ...who, administrator: true }, { userId: who.userId, photoId });
    expect(await reactivate()).toEqual(refused("signedOut"));
    for (const [name, ask] of Object.entries(others)) expect(await ask(), name).toEqual(notFound);
    expect(await tablesOf(who)).toEqual(before); // nothing of all this has changed a row
    expect([await triesOf(mario), await triesOf(anna)]).toEqual([0, 0]); // a wrong id costs no try
  });

  test("a photo is found only with the id of its owner, and no other page of the app takes the id of a user", async () => {
    const [who, other] = [await closed(), await closed()];
    const [[mine], [theirs]] = [await writePhotos(who), await writePhotos(other)];
    const { photo } = filesOf(mario);
    for (const size of ["small", "large"] as const) {
      const { data } = (await photo({ userId: who.userId, photoId: mine!.photoId, size })) as { data: Response };
      expect([data.status, Object.fromEntries(data.headers)]).toEqual([200, { "content-type": "image/jpeg" }]); // and `serve` adds that nobody keeps it
      expect(await sharp(await data.arrayBuffer()).metadata()).toMatchObject({ format: "jpeg", width: 900 });
    }
    for (const photoId of [theirs!.photoId, (await photosOf(anna))[0]!.photoId, "999999999"]) expect(await photo({ userId: who.userId, photoId })).toEqual(notFound);
    expect(await cards.list(mario, { filters: {}, userId: who.userId } as never)).toMatchObject(refused("invalidInput"));
  });
});

// ---------- the list ----------

describe("the list", () => {
  const lineOf = async ({ userId }: Viewer, by = mario) => done(await panel.list(by, {})).data.users.find((user) => user.userId === userId);

  test("has the last one first, and no open account", async () => {
    const [first, second] = [await closed(), await closed()];
    const { users } = done(await panel.list(mario, {})).data;
    expect(users.slice(0, 2).map(({ name }) => name)).toEqual([second.userName, first.userName]);
    expect(users.at(-1)).toMatchObject({ userId: gone.userId, name: "gone" });
    const days = users.map(({ deletedAt }) => deletedAt);
    expect(days).toEqual(days.toSorted().toReversed());
    expect(users.some(({ name }) => ["mario", "anna"].includes(name))).toBe(false);
  });

  test("says the value of the last night: the same as on the page of the user, also in dollars", async () => {
    const who = await closed();
    for (const by of [mario, { ...mario, currency: "USD" }] as const) {
      const { copies, value } = done(await panel.user(by, idOf(who))).data;
      expect([value.priced > 0, value.unpriced > 0]).toEqual([true, true]);
      expect(await lineOf(who, by)).toMatchObject({ copies, value });
    }
    // Without a rate of exchange every copy is one without a price
    const { copies } = (await lineOf(who))!;
    expect(await lineOf(who, { ...mario, currency: "GBP" as "USD" })).toMatchObject({ copies, value: { value: "0.00", priced: 0, unpriced: copies } });
  });

  test("of an account without copies says zero, and of one that no night has seen that no copy has a price yet", async () => {
    const [empty, sold, quick] = [await newPerson(), await newPerson(), await newPerson()];
    const { variantId } = await version("LOB-005", "first");
    const holding = await own(sold, variantId, 2, { daysAgo: 5 });
    await sql`SELECT portfolio.snapshot_value(${sold.userId}, current_date - 1)`.execute(db);
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (${holding}, -2, 'sale')`.execute(db);
    await own(quick, variantId, 3);
    for (const who of [empty, sold, quick]) await close(who);
    expect(await lineOf(empty)).toMatchObject({ copies: 0, value: { value: "0.00", priced: 0, unpriced: 0 } });
    expect(await lineOf(sold)).toMatchObject({ copies: 0, value: { value: "0.00", priced: 0, unpriced: 0 } });
    expect(await lineOf(quick)).toMatchObject({ copies: 3, value: { value: "0.00", priced: 0, unpriced: 3 } });
    expect(done(await panel.user(mario, idOf(quick))).data).toMatchObject({ copies: 3, value: { value: "1050.00", priced: 3, unpriced: 0 } });
  });
});

// ---------- the page of one user ----------

describe("the page of a user shows what the person saw", () => {
  /** As the person, but with the words and the currency of the administrator. */
  const inTheWordsOf = (by: Viewer, who: Viewer): Viewer => ({ ...who, language: by.language, cardLanguage: by.cardLanguage, currency: by.currency });

  test.each([["English and euro, with the usual prices", mario, null], ["Italian and dollars, with a preferred source", { ...mario, language: "it", currency: "USD" }, 7]] as const)(
    "the same names, codes and amounts, in %s", async (_, by, priceSourceId) => {
      const who = { ...(await completePerson()), priceSourceId };
      await sql`UPDATE portfolio.app_user SET price_source_id = ${priceSourceId} WHERE user_id = ${who.userId}`.execute(db);
      // The preferred source has another price for one card, so the answers are different when somebody forgets it
      const { variantId } = await version("MEW 199");
      await own(who, variantId);
      await asOwner((owner) => owner.query(`
        INSERT INTO market.price_current (variant_id, source_id, currency, metric, reference_price, captured_on) VALUES ($1, 7, 'EUR', 'trend', 4321, current_date) ON CONFLICT DO NOTHING`, [variantId]));
      const me = inTheWordsOf(by, who);
      const valueWith = async (source: number | null) => done(await cards.list({ ...me, priceSourceId: source }, { filters: {} })).data.summary.value.value;
      expect(await valueWith(7)).not.toBe(await valueWith(null));
      const [list, covers, sets, past] = [
        done(await cards.list(me, { filters: {}, sort: "value" })).data, done(await collections.list(me, {})).data.collections,
        done(await customSets.list(me, {})).data.customSets, done(await copies.history(me, {})).data,
      ];
      const { registeredAt } = done(await accounts.profile(who, {})).data;
      await close(who);

      expect(done(await panel.user(by, idOf(who))).data).toEqual({
        userId: who.userId, name: who.userName, registeredAt, deletedAt: expect.any(String), copies: list.summary.copies, cards: list.summary.cards, collections: covers.length, value: list.summary.value,
      });
      const shown = done(await panel.cards(by, idOf(who))).data;
      expect(shown).toMatchObject({ page: 1, pages: 1, total: list.total });
      expect(shown.items.map(({ holdingId, printing, version, lang, condition, copies, value }) => ({ holdingId, printing, version, lang, condition, copies, value }))).toEqual(
        list.items.map(({ holdingId, printing, version, lang, condition, copies, value }) => ({ holdingId, printing, version, lang, condition, copies, value })));

      const inside = done(await panel.collections(by, idOf(who))).data;
      expect(inside).toMatchObject({ page: 1, pages: 1, total: covers.length });
      expect(inside.items).toEqual(covers.map(({ collectionId, name, hue, takes, copies, value }) => ({
        collectionId, name, hue, takes, copies, value, description: `The ${name.replace("Blue ", "")} of ${who.userName}`, createdAt: expect.any(String) })));
      expect(inside.items.map(({ takes }) => takes.kind).sort()).toEqual(["all", "customSet", "game", "set"]);
      expect(done(await panel.customSets(by, idOf(who))).data).toEqual({
        page: 1, pages: 1, total: sets.length, items: sets.map(({ top: _, ...set }) => ({ ...set, description: "The ones to find", createdAt: expect.any(String) })) });

      // The history has a file as one item, and here each of its rows is a line
      const { items, total } = done(await panel.movements(by, idOf(who))).data;
      const alone = past.items.flatMap((item) => (item.type === "movement" ? [item] : []));
      const [ofFile] = past.items.flatMap((item) => (item.type === "import" ? [item.importId] : []));
      const inFile = done(await copies.importRows(me, { importId: ofFile! })).data.items;
      expect(total).toBe(alone.length + inFile.length);
      const known = new Map([...alone, ...inFile].map((one) => [one.movementId, one]));
      for (const { movementId, card, price, ...rest } of items) {
        const { day, kind, change, copy, price: theirs } = known.get(movementId)!;
        expect({ card, rest, price }).toEqual({ card: copy.printing.name, rest: { day, kind, change }, price: theirs && { typed: theirs.typed, amount: theirs.amount } });
      }
    });

  test("the cards say in which collections they are and which photos they have, and when a code is not enough", async () => {
    const who = await completePerson();
    const magician = String((await tablesOf(who)).holding_photo!.map(({ holding_id }) => holding_id).sort((a, b) => Number(a) - Number(b))[0]);
    done(await collections.putIn(who, call({ collectionId: await make(who, "a second one"), cards: [{ holdingId: magician, quantity: 1 }] })));
    const { rows: added } = await sql<{ id: string }>`
      INSERT INTO portfolio.holding_photo (holding_id, file_name, added_at) VALUES (${magician}, ${`${who.userId}-older.jpg`}, now() - interval '1 year') RETURNING photo_id::text AS id`.execute(db);
    await close(who);
    const { items } = done(await panel.cards(mario, idOf(who))).data;
    const [first] = (await photosOf(who)).map(({ photoId }) => photoId);
    expect(items.find(({ holdingId }) => holdingId === magician)).toMatchObject({ collections: ["a second one", "Blue favourites"], photos: [added[0]!.id, first], rarityTells: false });
    const ash = items.find(({ printing }) => printing.number === "RA05-EN057")!;
    expect([ash.rarityTells, ash.photos, ash.collections]).toEqual([true, [], ["Blue wanted"]]);
  });

  test("the cards are found by name in every language, by code and by expansion", async () => {
    const who = await closed();
    const found = async (search: string) => {
      const { items, total } = done(await panel.cards(mario, { ...idOf(who), search })).data;
      expect(total).toBe(items.length);
      return [...new Set(items.map(({ printing }) => printing.code))].sort();
    };
    expect(await found("mago nero")).toEqual(["LDD-I005", "LOB-005"]);
    expect(await found("DARK magician")).toEqual(["LDD-I005", "LOB-005"]);
    expect(await found("lob-5")).toEqual(["LDD-I005", "LOB-005"]);
    expect(await found("drago bianco occhi blu")).toEqual(["LDD-I005", "LOB-005"]);
    expect(await found("mew 199")).toEqual(["MEW 199/165"]);
    expect(await found("nobody has this")).toEqual([]);
  });

  test("in pages: no row is on two of them, a price that is missing is last, and after the last page there are still the totals", async () => {
    const who = await newPerson();
    const kinds = await manyKinds(who, 2 * PAGE_SIZE + 5);
    const made: string[] = [];
    for (let i = 0; i < PAGE_SIZE + 2; i++) made.push(await make(who, `Number ${i}`));
    // The last half was made before the first one. In each half they were made in the same moment, so there only the id says the order
    const half = made.length / 2;
    const [late, early] = [made.slice(0, half), made.slice(half)];
    await sql`UPDATE portfolio.collection SET created_at = now() - interval '1 day' * (CASE WHEN collection_id = ANY (${early}::bigint[]) THEN 2 ELSE 1 END) WHERE user_id = ${who.userId}`.execute(db);
    await sql`INSERT INTO portfolio.custom_set (user_id, name) SELECT ${who.userId}, 'List ' || n FROM generate_series(1, ${PAGE_SIZE + 1}::int) n`.execute(db);
    await close(who);

    const pagesOf = async <Item>(ask: (page: number) => Promise<{ items: Item[]; page: number; pages: number; total: number }>, total: number) => {
      const pages = Math.ceil(total / PAGE_SIZE);
      const items: Item[] = [];
      for (let page = 1; page <= pages; page++) {
        const answer = await ask(page);
        expect(answer).toMatchObject({ page, pages, total });
        items.push(...answer.items);
      }
      expect(items).toHaveLength(total);
      expect(await ask(pages + 1)).toEqual({ items: [], page: pages + 1, pages, total });
      return items;
    };
    const all = await pagesOf(async (page) => done(await panel.cards(mario, { ...idOf(who), page })).data, kinds.length);
    expect(new Set(all.map(({ holdingId }) => holdingId)).size).toBe(kinds.length);
    const values = all.map(({ value }) => (value === null ? -1 : Number(value)));
    expect(values).toEqual(values.toSorted((a, b) => b - a));
    expect(values.at(-1)).toBe(-1);
    expect((await pagesOf(async (page) => done(await panel.collections(mario, { ...idOf(who), page })).data, made.length)).map(({ collectionId }) => collectionId)).toEqual([...early, ...late]);
    const lists = await pagesOf(async (page) => done(await panel.customSets(mario, { ...idOf(who), page })).data, PAGE_SIZE + 1);
    expect(new Set(lists.map(({ customSetId }) => customSetId)).size).toBe(PAGE_SIZE + 1);
    await pagesOf(async (page) => done(await panel.movements(mario, { ...idOf(who), page })).data, kinds.length);
    expect(done(await panel.user(mario, idOf(who))).data).toMatchObject({ collections: made.length, copies: 2 * kinds.length });
  });

  test("the movements: the last day first, then the last written, also of the cards that are gone", async () => {
    const who = await newPerson();
    const { variantId } = await version("LOB-005", "first");
    const holding = await own(who, variantId, 2, { daysAgo: 9 });
    await file(who, [variantId, 1, 4], [variantId, 2, 4]);
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, unit_price, currency) VALUES (${holding}, 1, 'purchase', 12.5, 'USD')`.execute(db);
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, -quantity, 'loss' FROM portfolio.holding WHERE user_id = ${who.userId} AND quantity > 0`.execute(db);
    await close(who);
    const { items } = done(await panel.movements(mario, idOf(who))).data;
    const card = { text: "Dark Magician", lang: "en" };
    expect(items.map(({ day, change }) => [day, change])).toEqual([[ago(0), -6], [ago(0), 1], [ago(4), 2], [ago(4), 1], [ago(9), 2]]);
    expect(items[1]).toMatchObject({ card, kind: "purchase", price: { typed: { amount: "12.50", currency: "USD" }, amount: expect.stringMatching(/^1[01]\.\d\d$/) } });
    expect(done(await panel.cards(mario, idOf(who))).data).toMatchObject({ items: [], total: 0 });
  });

  test("an account given back between the check and the answer has no page and no file any more", async () => {
    const who = await closed();
    const owner = (await deletedAccount(mario, who.userId))!;
    expect([(await headOf(owner, mario))?.name, await nameOf(owner)]).toEqual([who.userName, who.userName]);
    done(await panel.reactivate(mario, call({ userId: who.userId })));
    expect([await headOf(owner, mario), await nameOf(owner), await deletedAccount(mario, who.userId)]).toEqual([null, null, null]);
  });
});

// ---------- files ----------

describe("the files", () => {
  test("are the ones that the person could download, with the user name in their name", async () => {
    const who = await completePerson();
    const before = { exportAll: files.everything, exportCards: files.cards };
    const texts: Record<string, string> = {};
    for (const [name, ask] of Object.entries(before)) texts[name] = await (done(await ask({ ...who, language: "it" }, {}, GET())).data as Response).text();
    await close(who);
    for (const [name, ending] of [["exportAll", "json"], ["exportCards", "csv"]] as const) {
      const answer = done(await filesOf({ ...mario, language: "it" })[name](idOf(who))).data as Response;
      expect(answer.headers.get("content-disposition")).toBe(`attachment; filename="cardcollector-${who.userName}-${mario.today}.${ending}"`);
      expect(await answer.text()).toBe(texts[name]);
    }
  });

  test("one at a time for each account", async () => {
    const [who, other] = [await closed(), await closed()];
    const { exportAll, exportCards } = filesOf(mario);
    const first = done(await exportAll(idOf(who))).data as Response;
    expect(await exportCards(idOf(who))).toEqual(refused("busy"));
    await (done(await exportCards(idOf(other))).data as Response).text();
    await first.text();
    await (done(await exportCards(idOf(who))).data as Response).text();
  });
});

// ---------- given back ----------

const signIn = (name: string, password = PASSWORD) => accounts.signIn({ sessionId: null, userAgent: null }, call({ name, password }), () => {});

describe("an account given back", () => {
  test("has every row as before the deletion, and the person signs in with the same password", async () => {
    const who = await completePerson();
    const before = await tablesOf(who);
    done(await accounts.deleteAccount(who, call({ password: PASSWORD }), () => {}));
    expect(await signIn(who.userName)).toEqual(refused("wrongCredentials"));
    expect(done(await panel.reactivate(mario, call({ userId: who.userId })))).toMatchObject({ data: {}, changeId: null });
    expect(await tablesOf(who)).toEqual({ ...before, session: [], app_user: [{ ...before.app_user![0], calendar_token: null }] });
    expect(await signIn(who.userName)).toMatchObject({ ok: true });
    // The panel has nothing more to say of it
    expect(await panel.user(mario, idOf(who))).toEqual(notFound);
    expect(await panel.reactivate(mario, call({ userId: who.userId }))).toEqual(notFound);
    expect(await panel.erase(mario, call({ userId: who.userId, password: PASSWORD }))).toEqual(notFound);
  });

  test("gets no notice of the expansions that came out while it was closed", async () => {
    const who = await newPerson();
    const noticesOf = async () => (await tablesOf(who)).set_notification!.length;
    const at = async () => (await sql<{ now: string }>`SELECT now()::text AS now`.execute(db)).rows[0]!.now;
    await asOwner((owner) => owner.query("UPDATE catalog.card_set SET first_seen_at = now() - interval '300 days', released_on = '2010-01-01'"));
    const set = (code: string) => addCards({ game: "yugioh", code, slug: `news-${code}`, name: code, released: 0, cards: [] });
    const start = await at();
    await close(who);
    await set("NWSA");
    const run = await at();
    expect(await writeSetNotices(db, start)).toBeGreaterThan(0); // for mario and anna
    done(await panel.reactivate(mario, call({ userId: who.userId })));
    expect(await writeSetNotices(db, run)).toBe(0);
    expect(await noticesOf()).toBe(0);
    await set("NWSB");
    await writeSetNotices(db, run);
    expect(await noticesOf()).toBe(1); // from now on they start again
  });
});

// ---------- erased ----------

describe("an account erased for good", () => {
  const erase = ({ userId }: Viewer, password = PASSWORD) => panel.erase(mario, call({ userId, password }));

  test("asks for the password of the administrator, which is counted, and leaves no row and no file", async () => {
    const who = await closed();
    const [photos, others] = [await writePhotos(who), await writePhotos(anna)];
    const [before, hers] = [await tablesOf(who), await tablesOf(anna)];
    expect(await erase(who, "not the right one")).toEqual(refused("wrongPassword"));
    expect(await triesOf(mario)).toBe(1);
    expect(await tablesOf(who)).toEqual(before);
    expect(await namesIn()).toEqual(expect.arrayContaining(photos.map(({ name }) => name)));

    done(await erase(who));
    expect(await triesOf(mario)).toBe(0);
    for (const [table, rows] of Object.entries(await tablesOf(who))) expect(rows, table).toEqual([]);
    expect(await tablesOf(anna)).toEqual(hers);
    for (const path of [[], ["small"]]) {
      const left = await namesIn(...path);
      for (const { name } of photos) expect(left).not.toContain(name);
      expect(left).toEqual(expect.arrayContaining(others.map(({ name }) => name)));
    }
    expect(done(await panel.list(mario, {})).data.users.map(({ userId }) => userId)).not.toContain(who.userId);
    expect(await erase(who)).toEqual(notFound);
    expect(await accounts.register({ sessionId: null, userAgent: null }, call({ name: who.userName, password: "three foils under the desk" }), () => {})).toMatchObject({ ok: true });
  });

  test("waits after too many wrong passwords, and stops when the password was replaced meanwhile", async () => {
    const who = await closed();
    await sql`UPDATE auth.credential SET failed_attempts = 5, blocked_until = now() + interval '30 seconds' WHERE user_id = ${mario.userId}`.execute(db);
    expect(await erase(who)).toEqual(refused("mustWait", { until: expect.any(String) }));
    await sql`UPDATE auth.credential SET failed_attempts = 0, blocked_until = NULL WHERE user_id = ${mario.userId}`.execute(db);

    const { rows: [old] } = await sql<{ hash: string }>`SELECT password_hash AS hash FROM auth.credential WHERE user_id = ${mario.userId}`.execute(db);
    let answer!: ReturnType<typeof erase>;
    await db.transaction().execute(async (trx) => {
      await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${mario.userId} FOR NO KEY UPDATE`.execute(trx);
      answer = erase(who);
      await vi.waitFor(async () => expect((await sql`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`.execute(db)).rows).toHaveLength(1), 10_000);
      await sql`UPDATE auth.credential SET password_hash = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2E$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g' WHERE user_id = ${mario.userId}`.execute(trx);
    });
    expect(await answer).toEqual(refused("wrongPassword"));
    await sql`UPDATE auth.credential SET password_hash = ${old!.hash} WHERE user_id = ${mario.userId}`.execute(db);
    expect((await tablesOf(who)).app_user).toHaveLength(1);
  });

  test("is erased also when the disk keeps a file: the other files go away, and the log says it", async () => {
    const who = await closed();
    const [first, second] = await writePhotos(who);
    await rm(join(folder, first!.name));
    await mkdir(join(folder, first!.name, "in the way"), { recursive: true });
    done(await erase(who));
    expect((await tablesOf(who)).app_user).toEqual([]);
    expect(await namesIn("small")).not.toContain(first!.name);
    expect(await namesIn()).not.toContain(second!.name);
    const lines = log.mock.calls.map(([text]) => JSON.parse(text as string) as Record<string, string>);
    expect(lines).toContainEqual(expect.objectContaining({ operation: "deletedUsers.erase", result: "saved, but not what comes after", error: expect.stringContaining("1 files of photos are still there") }));
    expect(lines).toContainEqual(expect.objectContaining({ operation: "deletedUsers.erase", result: "ok" }));
    await rm(join(folder, first!.name), { recursive: true });
  });

  test("given back and erased by two windows at the same moment: one of the two happens, and the other hears that the account is not there", async () => {
    const winners = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const who = await newPerson();
      await own(who, (await version("LOB-005", "first")).variantId);
      await close(who);
      const back = async () => {
        await new Promise((later) => setTimeout(later, i * 4)); // the erasure first checks the password
        return panel.reactivate(mario, call({ userId: who.userId }));
      };
      const [erased, given] = await Promise.all([erase(who), back()]);
      expect([erased.ok, given.ok].sort()).toEqual([false, true]);
      expect(erased.ok ? given : erased).toEqual(notFound);
      const { app_user: account, holding } = await tablesOf(who);
      expect([account![0]?.deleted_at, holding!.length]).toEqual(erased.ok ? [undefined, 0] : [null, 1]);
      winners.add(erased.ok ? "erased" : "given back");
    }
    expect([...winners].sort()).toEqual(["erased", "given back"]);
    const who = await closed();
    const twice = await Promise.all([erase(who), erase(who)]);
    expect(twice.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(twice).toContainEqual(notFound);
    expect(await triesOf(mario)).toBe(0);
  });
});
