import type { Page } from "@playwright/test";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

/** The holding of mario of a version, for the rows that a test writes. */
const holding = async (app: App, variant: string, lang: string) =>
  (await app.sql<{ id: string }>("SELECT holding_id::text AS id FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' AND variant_id = $1 AND lang_code = $2", [variant, lang]))[0]!.id;
const arrive = (app: App, id: string, copies: number) => app.sql("INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) VALUES ($1, $2, 'pack', current_date)", [id, copies]);

async function open(page: Page, app: App, address = "/trades") {
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
  await expect(page.getByRole("heading", { name: "Duplicates to trade" })).toBeVisible();
}
const panel = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const row = (page: Page, name: string) => panel(page, "The list").getByRole("listitem").filter({ has: page.getByRole("link", { name }) });
const message = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });

/** What "Copy as text" copies. The page is on plain http, where there is no clipboard, so the old command does it. `refused` is a browser that allows it only during a press. */
async function watchCopies(page: Page) {
  await page.addInitScript(() => {
    const at = window as unknown as { copied: string; refuses: boolean };
    const copy = document.execCommand.bind(document);
    document.execCommand = (command) => (at.refuses ? false : copy(command));
    document.addEventListener("copy", (event) => { at.copied = (event.target as HTMLTextAreaElement).value; });
  });
  return {
    refuse: (refuses: boolean) => page.evaluate((now) => { (window as unknown as { refuses: boolean }).refuses = now; }, refuses),
    copied: () => page.evaluate(() => (window as unknown as { copied?: string }).copied ?? ""),
  };
}

test("of five copies, with two to keep and two in a collection, at most three are offered, the most worn first", async ({ page, app }) => {
  const [italian, english] = [await holding(app, "40004", "it"), await holding(app, "40004", "en")];
  await arrive(app, italian, 1);
  await app.sql("UPDATE portfolio.collection_item SET quantity = 2 WHERE holding_id = $1", [italian]);
  await open(page, app);
  const magician = row(page, "Dark Magician");
  await expect(magician).toContainText("You have 5, 3 free");
  await expect(magician.getByRole("listitem")).toHaveText([/^1 ×\s*en\s*EX$/i, /^2 ×\s*it\s*NM$/i]);
  await expect(magician).toContainText(/€1,050\.00.*€350\.00 each/s);

  await page.getByRole("button", { name: "Keep one copy more" }).click();
  await expect(page.getByLabel("Copies to keep of each card")).toHaveValue("2");
  await expect(page.locator("[data-old]")).toHaveCount(0);
  await expect(magician.getByRole("listitem")).toHaveCount(2); // two are kept already, in the collection
  await page.getByRole("button", { name: "Keep one copy more" }).click();
  await expect(magician.getByRole("listitem")).toHaveText([/^1 ×\s*en\s*EX$/i, /^1 ×\s*it\s*NM$/i]);
  await page.reload();
  await expect(page.getByLabel("Copies to keep of each card")).toHaveValue("3");
  expect(await app.sql("SELECT holding_id FROM portfolio.collection_item WHERE holding_id = $1", [english])).toEqual([]);
});

test("a card that is left out stays out after a reload and when more copies arrive, until it is put back", async ({ page, app }) => {
  await open(page, app);
  await expect(panel(page, "Left out").getByRole("listitem")).toHaveText(/Island/);
  await row(page, "Dark Magician").getByRole("button", { name: "Leave Dark Magician out of the list" }).dblclick();
  await expect(row(page, "Dark Magician")).toBeHidden();
  await expect(panel(page, "Left out").getByRole("listitem")).toHaveCount(2);
  await arrive(app, await holding(app, "40004", "it"), 3);
  await page.reload();
  await expect(panel(page, "Left out").getByRole("listitem")).toHaveCount(2);
  await expect(row(page, "Dark Magician")).toBeHidden();
  await accessible(page);
  await panel(page, "Left out").getByRole("button", { name: "Put back Dark Magician" }).click();
  await expect(row(page, "Dark Magician")).toBeVisible();
  await message(page, "Dark Magician is back in the list").getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "Dark Magician")).toBeHidden();
  await expect(panel(page, "Left out").getByRole("listitem")).toHaveCount(2);
});

test("the text has the prices only when they are asked for, also with the values hidden", async ({ page, app }) => {
  await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || '{\"hideValues\": true}' WHERE username = 'mario'");
  const text = await watchCopies(page);
  await open(page, app, "/trades?game=yugioh");
  await expect(row(page, "Dark Magician")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("€");
  const copy = page.getByRole("button", { name: "Copy as text" });
  await copy.click();
  await expect(message(page, "copied")).toContainText("Name, set, number, version, language, condition and quantity.");
  const plain = await text.copied();
  expect(plain).toMatch(/^Duplicates to trade, \d+ copies\n\nYu-Gi-Oh!, /);
  expect(plain).toContain("1x Dark Magician, LOB-005, 1st Edition, EN, EX\n");
  expect(plain).not.toContain("€");
  await page.getByRole("switch", { name: "With prices" }).click();
  await copy.click();
  await expect(message(page, "copied")).toContainText("quantity and price.");
  expect(await text.copied()).toContain("1x Dark Magician, LOB-005, 1st Edition, EN, EX, €350.00 each\n");
  expect(await text.copied()).toMatch(/\n\nTotal €[\d,.]+, Cardmarket trend$/);
});

test("where the browser copies only during a press, the message has a button for it", async ({ page, app }) => {
  const text = await watchCopies(page);
  await open(page, app);
  await expect(row(page, "Dark Magician")).toBeVisible();
  await text.refuse(true);
  await page.getByRole("button", { name: "Copy as text" }).click();
  await expect(message(page, "The text is ready")).toBeVisible();
  await text.refuse(false);
  await message(page, "The text is ready").getByRole("button", { name: "Copy" }).click();
  await expect(message(page, "copied")).toBeVisible();
  expect(await text.copied()).toContain("Dark Magician");
});

test("a language keeps only its copies, and goes away with them", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("radio", { name: "Italian" }).click();
  await expect(page).toHaveURL(/lang=it/);
  await expect(row(page, "Dark Magician").getByRole("listitem")).toHaveText([/it\s*NM/i]);
  await page.getByRole("radio", { name: "English" }).click();
  await expect(row(page, "Dark Magician").getByRole("listitem")).toHaveText([/en\s*EX/i]);
  await app.sql("UPDATE portfolio.app_user SET keep_copies = 4 WHERE username = 'mario'");
  await page.reload();
  await expect(page.getByText("No duplicates to trade")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("You left out every duplicate."); // the Island has five copies
  await expect(page.getByRole("button", { name: "Copy as text" })).toBeDisabled();
  await page.goto("/trades?game=yugioh");
  await expect(page.getByRole("main")).toContainText("No free copy goes beyond the 4 you keep of each card.");
});
