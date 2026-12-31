import type { Page } from "@playwright/test";
import { enter, expect, PASSWORD, signedIn, test, WRONG, type App } from "./app.ts";

const endSessionOf = (app: App, name: string) => app.sql("DELETE FROM auth.session WHERE user_id = (SELECT user_id FROM portfolio.app_user WHERE username = $1)", [name]);
const names = async (app: App) => (await app.sql<{ name: string }>("SELECT username AS name FROM portfolio.app_user ORDER BY user_id")).map(({ name }) => name);
const palettes = (app: App) => app.sql("SELECT ui_settings ->> 'palette' AS palette FROM portfolio.app_user WHERE username IN ('mario', 'anna')");

/** Something typed in a form, and not sent. */
async function rename(page: Page) {
  await page.goto("/account");
  await page.getByLabel("User name").fill("anna.two");
  await page.getByLabel("Current password").first().fill(PASSWORD);
}
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click();
const ended = (page: Page) => page.getByRole("dialog", { name: "Your session has ended" });

for (const night of [false, true]) {
  test(`the session ends with a form filled in${night ? ", and the night passes" : ""}: nothing that was typed is lost`, async ({ page, context, app }) => {
    await signedIn(context, app, "anna");
    await page.clock.install();
    await rename(page);
    await endSessionOf(app, "anna");
    if (night) {
      const asked = page.waitForResponse(/api\/health/);
      await page.clock.fastForward("24:00:00");
      expect((await asked).status()).toBe(401);
    }
    await save(page);
    await expect(ended(page)).toBeVisible();
    await expect(ended(page).getByLabel("User name")).toHaveValue("anna");
    await expect(ended(page).getByLabel("User name")).toHaveAttribute("autocomplete", "username");
    const password = ended(page).getByLabel("Password", { exact: true });
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await expect(password).toBeFocused();
    await password.fill(WRONG);
    await page.keyboard.press("Enter");
    await expect(ended(page).getByText("User name or password not correct.")).toBeVisible();
    await password.fill(PASSWORD);
    await page.keyboard.press("Enter");
    await expect(ended(page)).toBeHidden();
    await expect(page.getByLabel("User name")).toHaveValue("anna.two");
    await save(page);
    await expect(page.getByRole("button", { name: "Menu of anna.two" })).toBeVisible();
    expect(await names(app)).toEqual(["mario", "anna.two", "gone"]);
  });
}

test("from the small window somebody else goes to the login, and then to the same page", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await rename(page);
  await endSessionOf(app, "anna");
  await save(page);
  await ended(page).getByRole("button", { name: "Sign in as somebody else" }).click();
  await expect(page).toHaveURL("/login?to=%2Faccount");
  await enter(page, "mario", PASSWORD);
  await expect(page).toHaveURL("/account");
  await expect(page.getByLabel("User name")).toHaveValue("mario");
});

test("when somebody else signs in in another tab, this one becomes the page of the new person by itself", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await rename(page);
  const other = await context.newPage();
  await other.goto("/login");
  await enter(other, "mario", PASSWORD);
  await expect(other.getByRole("heading", { name: "Your collection" })).toBeVisible();
  await expect(page.getByLabel("User name")).toHaveValue("mario");
  await expect(page.getByRole("button", { name: "Menu of mario" })).toBeVisible();
});

test("a tab that does not hear it saves nothing in the account of somebody else", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await page.addInitScript(() => addEventListener("storage", (event) => event.stopImmediatePropagation(), { capture: true }));
  await page.goto("/settings");
  const other = await context.newPage();
  await other.goto("/login");
  await enter(other, "mario", PASSWORD);
  await expect(other.getByRole("heading", { name: "Your collection" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu of anna" })).toBeVisible();
  await page.getByRole("radio", { name: "Graphite" }).click({ force: true }); // `check` would look whether it stays chosen, and the refusal takes it back
  await expect(ended(page)).toBeVisible();
  expect(await palettes(app)).toEqual([{ palette: "felt" }, { palette: "felt" }]);
});

test("when the same person signs in again in another tab, what was typed here stays and is saved", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await rename(page);
  const other = await context.newPage();
  await other.goto("/account");
  await other.getByRole("button", { name: "Sign out" }).first().click();
  await expect(other).toHaveURL("/login");
  await enter(other, "anna", PASSWORD);
  await expect(other.getByRole("heading", { name: "Your collection" })).toBeVisible();
  await expect(page.getByLabel("User name")).toHaveValue("anna.two");
  await save(page);
  await expect(page.getByRole("button", { name: "Menu of anna.two" })).toBeVisible();
});

test("on plain http with a number a change is saved and taken back", async ({ page, app }) => {
  await page.goto("/settings");
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
  await enter(page, "anna", PASSWORD);
  await expect(page).toHaveURL("/settings");
  await page.getByRole("button", { name: "Back to defaults" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "playmat");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "felt");
  expect(await palettes(app)).toEqual([{ palette: "felt" }, { palette: "felt" }]);
});

for (const lost of ["before", "after the headers", "session"] as const) {
  test(`who signs out ends on the login, also when ${lost === "session" ? "the session has already ended" : `the answer gets lost, ${lost}`}`, async ({ page, context, app }) => {
    await signedIn(context, app, "anna");
    await page.goto("/account");
    const press = page.getByRole("button", { name: "Sign out", exact: true });
    if (lost === "session") await endSessionOf(app, "anna");
    else {
      app.line.cut(lost);
      await press.click();
      await expect(page.getByText("There is no connection with the server.")).toBeVisible();
      app.line.mend();
    }
    await press.click();
    await expect(page).toHaveURL("/login");
    await expect(page.locator("body")).not.toContainText(/anna|There is no connection/);
    expect(await app.sql("SELECT 1 FROM auth.session JOIN portfolio.app_user USING (user_id) WHERE username = 'anna'")).toEqual([]);
  });
}
