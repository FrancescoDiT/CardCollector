import { beforeAll, expect, test, vi } from "vitest";
import { SETTINGS, canReset, settingsThat, startingSettings } from "@/contracts/settings.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { COLUMNS, savedSettings, type SavedSettings } from "@/server/settings/saved.ts";
import * as settings from "@/server/settings/settings.ts";
import { call, done, newPerson, refused } from "./help.ts";
import { randomSettings } from "./settings.random.ts";
import { tablesOf } from "./tables.ts";

beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

const rowOf = async ({ userId }: Viewer) =>
  (await sql<SavedSettings>`SELECT ui_lang, default_card_lang, default_condition, keep_copies, currency, ui_settings FROM portfolio.app_user WHERE user_id = ${userId}`.execute(db)).rows[0]!;
const settingsOf = async (who: Viewer) => savedSettings(await rowOf(who));
const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));

test("every setting is either one of the five columns or a key", async () => {
  const { rows } = await sql<{ name: string }>`
    SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'portfolio' AND table_name = 'app_user' ORDER BY 1`.execute(db);
  expect(rows.map(({ name }) => name)).toEqual(expect.arrayContaining(COLUMNS.map(([, column]) => column)));
  expect(COLUMNS.map(([name]) => name)).toEqual(settingsThat("column"));
});

test("three windows that change three settings at the same moment keep all three", async () => {
  const who = await newPerson();
  const before = await tablesOf(who);
  await Promise.all([{ palette: "felt" as const }, { currency: "USD" as const, accentHue: null }, { "notice.magic.released": false }].map(async (patch) => done(await settings.change(who, call(patch)))));
  expect(await settingsOf(who)).toEqual({ ...startingSettings, palette: "felt", currency: "USD", accentHue: null, "notice.magic.released": false });
  expect((await rowOf(who)).ui_settings).toEqual({ palette: "felt", accentHue: null, "notice.magic.released": false }); // null is a choice, and is saved
  expect((await tablesOf(who)).change).toEqual(before.change); // the same control goes back, so there is no undo
});

test("a value outside the list, an unknown setting and nothing at all are refused", async () => {
  const who = await newPerson();
  const before = await tablesOf(who);
  const wrong = [{}, { palette: "pink" }, { keepCopies: 9 }, { currency: "GBP" }, { accentHue: 360 }, { uiLang: "de" }, { is_admin: true }, { priceSourceId: 1 }, { palette: "felt", unknown: 1 }];
  for (const patch of wrong) expect(await settings.change(who, call(patch as never)), JSON.stringify(patch)).toMatchObject({ error: { code: "invalidInput" } });
  expect(await tablesOf(who)).toEqual(before);
});

test("every value of the list can be saved", async () => {
  const who = await newPerson();
  for (const [name, { schema }] of Object.entries(SETTINGS)) {
    const possible = [...("options" in schema ? schema.options : []), 0, 1, 4, 7, 30, 90, 365, 359, null, true, false];
    const values = possible.filter((value) => schema.safeParse(value).success);
    expect(values.length, name).toBeGreaterThan(1);
    for (const value of values) {
      done(await settings.change(who, call({ [name]: value })));
      expect(await settingsOf(who)).toMatchObject({ [name]: value });
    }
  }
});

test("back to defaults leaves the hidden values and the notices, and its undo gives the row back as it was", async () => {
  const who = await newPerson();
  done(await settings.change(who, call({ palette: "felt", mode: "system", accentHue: null, hideValues: true, "notice.prices": false, keepCopies: 3, uiLang: "it", currency: "USD" })));
  const before = await rowOf(who);
  const { changeId } = done(await settings.reset(who, call({})));
  expect(await rowOf(who)).toEqual({ ...before, ui_lang: "en", keep_copies: 1, currency: "EUR", ui_settings: { hideValues: true, "notice.prices": false } });
  expect(canReset(await settingsOf(who))).toBe(false);
  expect(done(await settings.reset(who, call({}))).changeId).toBeNull(); // a second one in a row has nothing to do
  expect(await takeBack(who, changeId)).toEqual({ ok: true, data: { notes: [] }, changeId: null });
  expect(await rowOf(who)).toEqual(before); // also `mode`, which was saved with its starting value
});

test("what was chosen between the reset and its undo stays", async () => {
  const who = await newPerson();
  done(await settings.change(who, call({ palette: "felt", font: "geist", defaultCondition: "EX", currency: "USD" })));
  const { changeId } = done(await settings.reset(who, call({})));
  done(await settings.change(who, call({ palette: "foil", defaultCondition: "GD" })));
  done(await takeBack(who, changeId));
  expect(await settingsOf(who)).toEqual({ ...startingSettings, palette: "foil", font: "geist", defaultCondition: "GD", currency: "USD" });
});

test("a reset, a choice and another reset, taken back in the two orders, give the same settings", async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const who = await newPerson();
    done(await settings.change(who, call({ palette: "felt", font: "geist", currency: "USD" })));
    const changes = [done(await settings.reset(who, call({}))).changeId];
    done(await settings.change(who, call({ palette: "foil", keepCopies: 2 })));
    changes.push(done(await settings.reset(who, call({}))).changeId);
    for (const i of order) done(await takeBack(who, changes[i]!));
    expect(await settingsOf(who)).toEqual({ ...startingSettings, palette: "foil", font: "geist", currency: "USD", keepCopies: 2 });
    expect(await takeBack(who, changes[0]!)).toEqual(refused("alreadyUndone", { notes: [] }));
  }
});

test("random stories: the settings are as if the resets that were taken back had never been made", async () => {
  for (let seed = 1; seed <= 60; seed++) expect(await randomSettings(seed), `seed ${seed}`).toEqual([]);
});
