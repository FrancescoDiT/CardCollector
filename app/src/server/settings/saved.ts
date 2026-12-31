// The settings as the database has them: five columns, because it uses them itself, and the keys of `ui_settings`. Nobody else sees the difference.
import "server-only";
import { SETTINGS, settingsFrom, settingsThat, type SettingName, type Settings } from "@/contracts/settings.ts";

type Column = "ui_lang" | "default_card_lang" | "default_condition" | "keep_copies" | "currency";

/** Each setting with a column of its own. */
export const COLUMNS: readonly (readonly [SettingName, Column])[] = settingsThat("column").map((name) => [name, (SETTINGS[name].rest as { column: Column }).column] as const);

/** A row of `portfolio.app_user`, or the part of it that has the settings. */
export type SavedSettings = Record<Column, unknown> & { ui_settings: Record<string, unknown> };

/** Whatever is saved, also by hand, every setting has a value that the app knows. */
export const savedSettings = (row: SavedSettings): Settings =>
  settingsFrom({ ...row.ui_settings, ...Object.fromEntries(COLUMNS.map(([name, column]) => [name, row[column]])) });
