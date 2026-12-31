// Many random choices and "back to defaults", some of them taken back in any order. After each step the row is the one that the same story gives without
// the resets that were taken back. Answers with what is wrong.
import { SETTINGS, canReset, startingSettings, type SettingName, type Settings } from "@/contracts/settings.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import { COLUMNS, savedSettings, type SavedSettings } from "@/server/settings/saved.ts";
import { change, reset } from "@/server/settings/settings.ts";
import { call, done, forget, newPerson } from "./help.ts";

const CHOICES: Partial<{ [Name in SettingName]: Settings[Name][] }> = {
  palette: ["playmat", "felt", "foil"], accentHue: [209, null, 12], hideValues: [true, false], "notice.prices": [true, false], defaultRange: [365, 7],
  // Never the starting value: the undo cannot know whether somebody has chosen it (WU-42, step 6).
  currency: ["USD"], keepCopies: [2, 3], uiLang: ["it"],
};
type Step = { choice: Partial<Settings> } | { changeId: string; undone: boolean };

const isColumn = (name: string) => COLUMNS.some(([column]) => column === name);
/** The row that the steps leave, one after the other. */
function replay(steps: Step[]): SavedSettings {
  const row = { ui_settings: {} as Record<string, unknown> } as SavedSettings;
  const start = () => { for (const [name, column] of COLUMNS) row[column] = startingSettings[name]; };
  start();
  for (const step of steps) {
    if ("choice" in step) {
      for (const [name, column] of COLUMNS) if (step.choice[name] !== undefined) row[column] = step.choice[name];
      for (const [name, value] of Object.entries(step.choice)) if (!isColumn(name)) row.ui_settings[name] = value;
    } else if (!step.undone) {
      start();
      row.ui_settings = Object.fromEntries(Object.entries(row.ui_settings).filter(([name]) => SETTINGS[name as SettingName].rest.stays));
    }
  }
  return row;
}

export async function randomSettings(seed: number, length = 16): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
  const who = await newPerson();
  const story: string[] = [];
  const steps: Step[] = [];
  const now = async () =>
    (await sql<SavedSettings>`SELECT ui_lang, default_card_lang, default_condition, keep_copies, currency, ui_settings FROM portfolio.app_user WHERE user_id = ${who.userId}`.execute(db)).rows[0]!;

  const takeBack = async () => {
    const left = steps.filter((step): step is Step & { changeId: string } => "changeId" in step && !step.undone);
    if (left.length === 0) return;
    const step = pick(left);
    done(await undo(who, call({ changeId: step.changeId })));
    Object.assign(step, { undone: true });
    story.push(`undo of reset ${steps.indexOf(step)}`);
  };
  for (let i = 0; i < length + 6; i++) {
    const what = i >= length ? "undo" : pick(["choice", "choice", "choice", "reset", "reset", "undo"] as const);
    if (what === "choice") {
      const names = Object.keys(CHOICES).filter(() => below(4) === 0) as SettingName[];
      if (names.length === 0) continue;
      const choice = Object.fromEntries(names.map((name) => [name, pick(CHOICES[name] as unknown[])])) as Partial<Settings>;
      done(await change(who, call(choice)));
      steps.push({ choice });
      story.push(JSON.stringify(choice));
    } else if (what === "reset") {
      const possible = canReset(savedSettings(await now()));
      const { changeId } = done(await reset(who, call({})));
      if (possible !== (changeId !== null)) return [`the undo of a reset is offered: ${changeId !== null}, there was something to do: ${possible}`, ...story];
      if (changeId) steps.push({ changeId, undone: false });
      story.push(`reset ${steps.length - 1}${changeId ? "" : ", with nothing to do"}`);
    } else await takeBack();
    const [is, should] = [await now(), replay(steps)].map((row) => JSON.stringify(row, ["ui_settings", ...COLUMNS.map(([, column]) => column), ...Object.keys(SETTINGS).sort()]));
    if (is !== should) return [`is ${is}`, `should be ${should}`, ...story];
  }
  await forget(who);
  return [];
}
