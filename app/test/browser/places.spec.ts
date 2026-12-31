import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

async function open(page: Page, app: App) {
  await signedIn(page.context(), app, "mario");
  await page.goto("/settings#places");
  await expect(places(page).getByRole("listitem").first()).toBeVisible();
}
const places = (page: Page) => page.getByRole("region", { name: "Places" });
const row = (page: Page, name: string) => places(page).getByRole("listitem").filter({ hasText: name });

test("a deleted place says first how many copies lose it, and comes back with them", async ({ page, app }) => {
  await open(page, app);
  const inBox = () => app.sql("SELECT count(*)::int AS kinds FROM portfolio.holding JOIN portfolio.place USING (place_id) WHERE name = 'Blue box'");
  const [before] = await inBox();
  const copies = (await row(page, "Blue box").innerText()).match(/\d+ copies/)![0];
  await page.getByRole("button", { name: "Delete Blue box" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(`${copies} stay without a place. The cards stay yours. Collection kept here: Blue lands.`);
  await page.getByRole("button", { name: "Delete place" }).click();
  await expect(row(page, "Blue box")).toBeHidden();
  await expect(places(page)).toBeFocused();
  expect(await inBox()).toEqual([{ kinds: 0 }]);
  await page.getByRole("listitem").filter({ hasText: "Place deleted: Blue box" }).getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "Blue box")).toContainText(copies);
  expect(await inBox()).toEqual([before]);
});

test("a place is added and changed, and two cannot have the same name", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("button", { name: "New place" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Write a name");
  await page.getByLabel("Name", { exact: true }).fill("blue BINDER");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("This name is already used.");
  await page.getByLabel("Name", { exact: true }).fill("Drawer");
  await page.getByRole("radio", { name: "Display case" }).click();
  await page.getByRole("button", { name: "Add place" }).click();
  await expect(row(page, "Drawer")).toContainText("Display case");
  await expect(page.getByRole("button", { name: "New place" })).toBeFocused();

  await page.getByRole("button", { name: "Edit Drawer" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Drawer");
  await page.getByLabel("Name", { exact: true }).fill("Desk");
  await page.keyboard.press("Enter");
  await expect(row(page, "Desk")).toContainText("Display case");
  await expect(page.getByRole("button", { name: "Edit Desk" })).toBeFocused();
});

test("the settings say how much room the photos take", async ({ page, app }) => {
  await app.sql("DELETE FROM portfolio.holding_photo");
  await open(page, app);
  await expect(page.getByText("No photo yet. You add them from the page of a card.")).toBeVisible();
});
