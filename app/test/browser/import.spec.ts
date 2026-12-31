import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

const FILE = "code;copies;price;source\nMRD-127;2;1,50;purchase\nBLCR-EN101;1;;gift\nNOBODY-001;1;;\nLOB-005;many;;\n";

/** In the database mario has a draft already, blue-new.csv: one card is ready, one has to be chosen, one is not there, and one has wrong copies. */
async function open(page: Page, app: App) {
  await signedIn(page.context(), app, "mario");
  await page.goto("/cards/import");
  await expect(page.getByRole("heading", { name: "Import a file", level: 1 })).toBeVisible();
  await expect(box(page)).toHaveValue(/MRD-127/);
}
const choose = async (page: Page, text: string, name = "cards.csv") => {
  await page.locator("input[type=file]").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
  await expect(page.getByText(`File: ${name}`)).toBeVisible();
  await expect(box(page)).toHaveValue(text);
};
const box = (page: Page) => page.getByRole("textbox", { name: "Rows of the file" });
const yes = (page: Page) => page.getByRole("button", { name: /^Import \d+ rows?$/ });
const row = (page: Page, line: number) => page.getByRole("row").filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${line}$`) }) });
const pick = async (page: Page, line: number, card: RegExp) => {
  await page.getByRole("combobox", { name: `Card of line ${line}` }).click();
  await page.getByRole("option", { name: card }).click();
};
const counts = async (app: App) =>
  (await app.sql<{ copies: number; movements: number; imports: number }>(
    `SELECT (SELECT sum(quantity)::int FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = 'mario') AS copies,
            (SELECT count(*)::int FROM portfolio.movement JOIN portfolio.holding USING (holding_id) JOIN portfolio.app_user USING (user_id) WHERE username = 'mario') AS movements,
            (SELECT count(*)::int FROM portfolio.import_batch JOIN portfolio.app_user USING (user_id) WHERE username = 'mario') AS imports`))[0]!;
/** Every change waits this long before it arrives. */
const slow = (page: Page, ms: number) =>
  page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, ms));
    await route.continue().catch(() => {}); // the page is already closed
  });

test("a file is looked at, brought in with one yes, and taken back as a whole", async ({ page, app }) => {
  await open(page, app);
  const before = await counts(app);
  await choose(page, FILE);
  await expect(page.getByText("1 row ready, 2 copies. 3 rows stay out until you fix them.")).toBeVisible();
  await expect(row(page, 2)).toContainText("Magician of Faith");
  await expect(row(page, 3)).toContainText("2 cards fit this row");
  await pick(page, 3, /Starlight Rare/);
  await expect(row(page, 3)).toContainText("Ready");
  await expect(page.getByText("2 rows ready, 3 copies. 2 rows stay out until you fix them.")).toBeVisible();
  expect(await counts(app)).toEqual(before);

  await yes(page).click();
  await expect(page.getByText("2 rows imported, 3 copies.")).toBeVisible();
  await expect(page.getByText(/^You chose the card/)).toBeVisible();
  await expect(row(page, 5)).toContainText("many");
  expect(await counts(app)).toEqual({ copies: before.copies + 3, movements: before.movements + 2, imports: before.imports + 1 });

  await page.getByRole("button", { name: "Undo the import" }).click();
  await expect(yes(page)).toHaveText("Import 2 rows");
  await expect(box(page)).toHaveValue(FILE);
  expect(await counts(app)).toEqual(before);
});

test("the rows left out are corrected on their own, and another file starts from an empty page", async ({ page, app }) => {
  await open(page, app);
  await choose(page, FILE);
  await yes(page).click();
  await page.getByRole("button", { name: "Fix these rows" }).click();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue(/^code;copies;price;source\nBLCR-EN101;1;;gift\nNOBODY-001;1;;\nLOB-005;many;;\n?$/);
  await box(page).fill((await box(page).inputValue()).replace("many", "3"));
  await expect(page.getByText("1 row ready, 3 copies.")).toBeVisible();
  await yes(page).click();
  await expect(page.getByText("1 row imported, 3 copies.")).toBeVisible();
  await page.getByRole("button", { name: "Import another file" }).click();
  await expect(box(page)).toHaveValue("");
  await page.reload();
  await expect(box(page)).toHaveValue("");
  await expect(page.getByText("2. Check the columns")).toBeHidden();
});

test("two lines corrected one after the other on a slow line are both in the preview, and the yes waits for them", async ({ page, app }) => {
  await open(page, app);
  await choose(page, FILE);
  await slow(page, 2000);
  await box(page).fill(FILE.replace("many", "4"));
  await expect(yes(page)).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(1200); // the first text has left
  await box(page).fill(FILE.replace("many", "4").replace("NOBODY-001", "LOB-010"));
  await yes(page).dispatchEvent("click"); // it does nothing
  await expect(row(page, 4)).toContainText("Hitotsu-Me Giant", { timeout: 15_000 });
  await expect(row(page, 5)).toContainText("4");
  await expect(page.getByText("3 rows ready, 7 copies. 1 row stays out until you fix it.")).toBeVisible();
  await expect(yes(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect(box(page)).toHaveValue(FILE.replace("many", "4").replace("NOBODY-001", "LOB-010"));
});

test("a corrected text whose answer gets lost is in the preview all the same, and without a connection a button sends it again", async ({ page, app }) => {
  await open(page, app);
  await choose(page, FILE);
  app.line.cut("before", 1);
  const fixed = FILE.replace("NOBODY-001", "LOB-010");
  await box(page).fill(fixed);
  await expect(row(page, 4)).toContainText("Hitotsu-Me Giant");
  await expect(yes(page)).not.toHaveAttribute("aria-disabled", "true");

  app.line.drop();
  const more = fixed.replace("many", "4");
  await box(page).fill(more);
  const source = page.getByRole("alert").filter({ hasText: "no connection" }).first();
  await expect(source).toBeVisible();
  await expect(box(page)).toHaveValue(more);
  app.line.mend();
  await source.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("3 rows ready, 7 copies. 1 row stays out until you fix it.")).toBeVisible();
  await expect(box(page)).toHaveValue(more);
  await expect(yes(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("alert").filter({ hasText: "no connection" })).toHaveCount(0);
});

test("an empty box and a file that is not a list say why, and bring nothing in", async ({ page, app }) => {
  await open(page, app);
  const before = await counts(app);
  await box(page).fill("");
  await expect(page.getByRole("alert").filter({ hasText: "There is no text" })).toBeVisible();
  await expect(yes(page)).toHaveAttribute("aria-disabled", "true");
  await yes(page).dispatchEvent("click");
  await page.locator("input[type=file]").setInputFiles({ name: "cards.xlsx", mimeType: "text/csv", buffer: Buffer.from("PK\u0003\u0004\0\0") });
  await expect(page.getByRole("alert").filter({ hasText: "not a CSV file" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "cards.csv", mimeType: "text/csv", buffer: Buffer.alloc(5_000_001, "x") });
  await expect(page.getByRole("alert").filter({ hasText: "5 MB" })).toBeVisible();
  expect(await counts(app)).toEqual(before);
});

test("what another window has changed is on the page before the yes brings it in", async ({ page, app, context }) => {
  await open(page, app);
  await choose(page, FILE);
  const other = await context.newPage();
  await other.goto("/cards/import");
  await other.getByRole("radio", { name: "Yesterday" }).click();
  const day = await other.locator("input[type=date]").inputValue();
  await expect(yes(other)).not.toHaveAttribute("aria-disabled", "true");
  const before = await counts(app);

  await yes(page).click();
  await expect(page.locator("input[type=date]")).toHaveValue(day);
  expect(await counts(app)).toEqual(before);

  await other.getByRole("radio", { name: "Today" }).click();
  await expect(yes(other)).not.toHaveAttribute("aria-disabled", "true");
  await pick(page, 3, /Secret Rare/);
  await expect(page.locator("input[type=date]")).not.toHaveValue(day);
  expect(await counts(app)).toEqual(before);
  await expect(row(page, 3)).toContainText("Ready");
  await yes(page).click();
  await expect(page.getByText("2 rows imported, 3 copies.")).toBeVisible();
  await expect.poll(() => counts(app)).toMatchObject({ copies: before.copies + 3 });
});

test("the chosen cards are still there after a look at another page", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "code\nBLCR-EN101\nBLCR-EN015\nLOB-005");
  await pick(page, 2, /Starlight Rare/);
  await pick(page, 3, /Awakening/);
  await expect(yes(page)).toHaveText("Import 3 rows");
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "History", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(yes(page)).toHaveText("Import 3 rows");
  await expect(row(page, 2)).toContainText("Starlight Rare");
  await expect(row(page, 3)).toContainText("Awakening of the Crystal Ultimates");
});

test("a file without the names of its columns is read by saying what they are", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "Magician of Faith;MRD-127;2\nHitotsu-Me Giant;LOB-010;5\n");
  const column = (n: number) => page.getByRole("combobox", { name: `Column ${n}` });
  await expect(column(1)).toBeVisible();
  for (const [n, field] of [[1, "Name"], [2, "Code"], [3, "Copies"]] as const) {
    if ((await column(n).textContent())?.includes(field)) continue;
    await column(n).click();
    await page.getByRole("option", { name: field, exact: true }).click();
    await expect(column(n)).toContainText(field);
  }
  await expect(page.getByText("2 rows ready, 7 copies.")).toBeVisible();
  await expect(row(page, 1)).toContainText("Magician of Faith");
  await column(3).click();
  await page.getByRole("option", { name: "Do not use", exact: true }).click();
  await expect(page.getByText("2 rows ready, 2 copies.")).toBeVisible();
  await expect(row(page, 2)).toContainText("1");
});

test("one download at a time: the second one says to wait, and the first one is saved", async ({ page, app }) => {
  await app.sql(`
    WITH person AS (SELECT user_id FROM portfolio.app_user WHERE username = 'mario'),
    kinds AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
              SELECT user_id, variant_id, lang, condition FROM person, catalog.printing_variant, unnest('{it,en,de,fr,es}'::text[]) lang, unnest('{MT,NM,EX,GD,LP,PL,PO}'::text[]) condition
              ON CONFLICT DO NOTHING RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind, note) SELECT holding_id, 1, 'pack', (SELECT string_agg(md5(random()::text), ' ') FROM generate_series(1, 25) WHERE holding_id > 0) FROM kinds`); // notes that do not get shorter on the way
  await signedIn(page.context(), app, "mario");
  await page.goto("/settings");
  await expect(page.getByText(/\d+ kinds of copy/)).toBeVisible();
  const line = await page.context().newCDPSession(page);
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: 50_000, uploadThroughput: 400_000 });
  const saved = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: "Download JSON" }).click();
  await expect(page.getByRole("button", { name: "Download JSON" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Download CSV" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /again/ })).toBeVisible();
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  expect((await saved).suggestedFilename()).toMatch(/^cardcollector-.+\.json$/);
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
});

test("the window that deletes the account offers the two files first", async ({ page, app }) => {
  await signedIn(page.context(), app, "anna");
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete the account" }).click();
  const saved = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Download CSV" }).click();
  expect((await saved).suggestedFilename()).toMatch(/^cardcollector-.+\.csv$/);
  await expect(page.getByRole("dialog")).toContainText("Delete the account?");
});
