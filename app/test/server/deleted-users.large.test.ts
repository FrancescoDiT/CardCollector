// The panel about a deleted account with 10,000 kinds of owned copies: its numbers in the list against its page, and its times. The limits are in "Speed" of 01-architecture.md:
// 200 ms for a reading, 100 ms for a writing.
import { beforeAll, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import * as panel from "@/server/deleted-users/deleted-users.ts";
import { PASSWORD } from "../database/people.ts";
import { asOwner } from "./cards.ts";
import { anna, call, close, done, mario, newPerson, own, viewer } from "./help.ts";
import { tablesOf } from "./tables.ts";
import { once, quick } from "./times.ts";

const [READING, WRITING] = [200, 100];
const administrator = viewer(anna.userId, true, "anna");
const { userId } = mario;

// The person with many cards is the administrator of this database: here anna is, and mario has closed the account
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await asOwner(async (owner) => {
    await owner.query("UPDATE portfolio.app_user SET is_admin = false WHERE user_id = $1", [userId]);
    await owner.query("UPDATE portfolio.app_user SET is_admin = true WHERE user_id = $1", [anna.userId]);
    for (const cards of [60, 200, 1000])
      await owner.query(`
        WITH made AS (INSERT INTO portfolio.custom_set (user_id, name) VALUES ($1, 'List of ' || $2::int) RETURNING custom_set_id)
        INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position)
        SELECT custom_set_id, printing_id, row_number() OVER (ORDER BY printing_id) FROM made, (SELECT printing_id FROM catalog.printing ORDER BY md5(printing_id::text) LIMIT $2) p`, [userId, cards]);
    await owner.query("ANALYZE portfolio.custom_set, portfolio.custom_set_card");
  });
  await close(mario);
});

test("the list says the same copies and the same value as the page of the user", async () => {
  await asOwner((owner) => owner.query("SELECT portfolio.snapshot_value($1, current_date)", [userId])); // without the limit of time of the app, as the nightly program
  const line = done(await panel.list(administrator, {})).data.users.find((user) => user.userId === userId)!;
  const { copies, value, collections } = done(await panel.user(administrator, { userId })).data;
  expect({ copies: line.copies, value: line.value }).toEqual({ copies, value });
  expect(copies).toBeGreaterThan(20_000);
  expect(done(await panel.collections(administrator, { userId })).data.total).toBe(collections);
}, 60_000);

test("every reading of the panel respects its limit", async () => {
  const readings: [string, () => Promise<Parameters<typeof done>[0]>][] = [
    ["list", () => panel.list(administrator, {})],
    ["user", () => panel.user(administrator, { userId })],
    ["cards", () => panel.cards(administrator, { userId })],
    ["cards, a page in the middle", () => panel.cards(administrator, { userId, page: 80 })],
    ["cards, by name", () => panel.cards(administrator, { userId, search: "dark dragon" })],
    ["cards, by expansion", () => panel.cards(administrator, { userId, search: "set 12" })],
    ["collections", () => panel.collections(administrator, { userId })],
    ["custom sets", () => panel.customSets(administrator, { userId })],
    ["movements", () => panel.movements(administrator, { userId })],
    ["movements, the last page", () => panel.movements(administrator, { userId, page: 200 })],
  ];
  for (const [what, ask] of readings) await quick(READING, what, async () => done(await ask()));
});

test("an account is given back, and a small one erased, within the limit of a writing", async () => {
  const back = async () => done(await panel.reactivate(administrator, call({ userId })));
  await quick(WRITING, "an account given back", back, () => close(mario));
  await close(mario);

  const { rows: [version] } = await sql<{ id: string }>`SELECT min(variant_id)::text AS id FROM catalog.printing_variant`.execute(db);
  let small = "";
  const prepare = async () => {
    const who = await newPerson();
    await own(who, version!.id);
    await close(who);
    small = who.userId;
  };
  await quick(WRITING, "a small account erased", async () => done(await panel.erase(administrator, call({ userId: small, password: PASSWORD }))), prepare);
});

test("the large account is erased whole, once and over the limit of a writing", async () => {
  done(await once(5_000, "the large account erased", () => panel.erase(administrator, call({ userId, password: PASSWORD })))); // under the time that the database gives to a statement, also on a busy machine
  for (const [table, rows] of Object.entries(await tablesOf(mario))) expect(rows.length, table).toBe(0);
});
