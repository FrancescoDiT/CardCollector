import "server-only";
import * as contracts from "@/contracts/settings.ts";
import { SETTINGS, canReset, settingsThat, startingSettings, type SettingName, type Settings } from "@/contracts/settings.ts";
import { sql } from "../db.ts";
import { defineReading, defineWriting } from "../operation.ts";
import { COLUMNS, savedSettings, type SavedSettings } from "./saved.ts";

/** It makes no query: the check of the session has already read everything. */
export const frame = defineReading(contracts.frame, async ({ viewer: { userName, administrator, settings, today, rateOn, pricesDay } }) => ({
  userName, administrator, settings, today, rateOn, pricesDay,
}));

type Some = Partial<Settings>;
const some = (names: readonly SettingName[], from: Some): Some => Object.fromEntries(names.filter((name) => from[name] !== undefined).map((name) => [name, from[name]]));

const IN_COLUMNS = settingsThat("column");
/** The keys of `ui_settings`. */
const IN_KEYS = (Object.keys(SETTINGS) as SettingName[]).filter((name) => !IN_COLUMNS.includes(name));

/** Only what has changed, in one statement, so two windows with two different settings both keep theirs. */
export const change = defineWriting(contracts.change, async ({ viewer: { userId }, trx }, patch) => {
  await trx
    .updateTable("portfolio.app_user")
    .set({ ...Object.fromEntries(COLUMNS.map(([name, column]) => [column, patch[name]])), ui_settings: sql`ui_settings || ${JSON.stringify(some(IN_KEYS, patch))}::jsonb` })
    .where("user_id", "=", userId)
    .execute();
  return { data: {} };
});

/** What "back to defaults" takes away: every key but "hide the values" and the notices. */
const GOING = IN_KEYS.filter((name) => !SETTINGS[name].rest.stays);

export const reset = defineWriting(
  contracts.reset,
  async ({ viewer: { userId }, trx }) => {
    const { rows: [now] } = await sql<SavedSettings>`
      SELECT ui_lang, default_card_lang, default_condition, keep_copies, currency, ui_settings FROM portfolio.app_user WHERE user_id = ${userId}`.execute(trx);
    const old = savedSettings(now!);
    if (!canReset(old)) return { data: {}, before: null };
    await trx
      .updateTable("portfolio.app_user")
      .set({ ...Object.fromEntries(COLUMNS.map(([name, column]) => [column, startingSettings[name]])), ui_settings: sql`ui_settings - ${GOING}::text[]` })
      .where("user_id", "=", userId)
      .execute();
    // Every key that has gone, also one with its starting value, and the columns that were different from the start.
    const kept = [...GOING.filter((name) => name in now!.ui_settings), ...IN_COLUMNS.filter((name) => old[name] !== startingSettings[name])];
    return { data: {}, before: some(kept, old) };
  },
  {
    undo: async ({ viewer: { userId }, trx, changeId, before }) => {
      const kept = contracts.change.input.parse(before);
      // A later reset that still counts would have taken these settings away too, so they go in what it keeps. What it has kept itself wins.
      const { numAffectedRows: later } = await sql`
        UPDATE portfolio.change SET before = ${JSON.stringify(kept)}::jsonb || before
         WHERE user_id = ${userId} AND change_id = (
               SELECT n.change_id FROM portfolio.change m JOIN portfolio.change n USING (user_id, operation)
                WHERE m.user_id = ${userId} AND m.change_id = ${changeId} AND n.undone_at IS NULL AND n.made_at > m.made_at ORDER BY n.made_at LIMIT 1)`.execute(trx);
      if (later) return;
      // What the person has chosen again since stays. A column does not say whether somebody has chosen its value, so one with the starting value counts as not chosen.
      const columns = COLUMNS.filter(([name]) => kept[name] !== undefined);
      await trx
        .updateTable("portfolio.app_user")
        .set({
          ...Object.fromEntries(columns.map(([name, column]) => [column, sql`CASE WHEN ${sql.ref(column)} = ${startingSettings[name]} THEN ${kept[name]} ELSE ${sql.ref(column)} END`])),
          ui_settings: sql`${JSON.stringify(some(IN_KEYS, kept))}::jsonb || ui_settings`,
        })
        .where("user_id", "=", userId)
        .execute();
    },
  },
);
