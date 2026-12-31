import type { Page } from "@playwright/test";
import { byHand, enter, expect, NEW, PASSWORD, signedIn, test } from "./app.ts";
import type { Cut } from "./line.ts";

async function fill(page: Page, name: string, password = NEW) {
  await page.getByLabel("User name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
}
const send = (page: Page) => page.getByRole("button", { name: "Create the account" }).click();

test("a new account is made only with the keyboard, and its first page says what to do", async ({ page, app }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page.getByLabel("User name")).toHaveAttribute("autocomplete", "username");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("autocomplete", "new-password");
  await page.getByLabel("User name").focus();
  await page.keyboard.type("luigi");
  await page.keyboard.press("Tab");
  await page.keyboard.type(NEW);
  await expect(page.getByRole("meter", { name: "Password length" })).toHaveAttribute("aria-valuetext", "Long enough");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Hello, luigi" })).toBeVisible();
  await expect(page.getByText("Your binder is empty. Start from here.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Choose how it looks" })).toHaveAttribute("href", "/settings");
  expect(await app.sql("SELECT is_admin AS administrator, ui_lang AS language FROM portfolio.app_user WHERE username = 'luigi'")).toEqual([{ administrator: false, language: "en" }]);
});

test("who has nothing yet has a page like the others, without a mistake", async ({ page }) => {
  const mistakes: string[] = [];
  page.on("pageerror", (error) => mistakes.push(String(error)));
  await page.goto("/register");
  await fill(page, "luigi");
  await send(page);
  await expect(page.getByRole("heading", { name: "Hello, luigi" })).toBeVisible();
  for (const address of ["/account", "/settings"]) {
    await page.goto(address);
    await expect(page.locator("[data-failed]")).toHaveCount(0);
  }
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete the account" }).click();
  await expect(page.getByRole("dialog")).toContainText("see your profile. Your binder is empty.");
  expect(mistakes).toEqual([]);
});

test("a name and a password that cannot be are said before anything is sent, and a common password by the server", async ({ page, app }) => {
  await page.goto("/register");
  await fill(page, "a!", "short");
  await send(page);
  await expect(page.getByText("Use 3 to 30 letters, numbers, dots, dashes or underscores.")).toBeVisible();
  await expect(page.getByText("The password needs at least 15 characters.")).toBeVisible();
  await expect(page.getByLabel("User name")).toBeFocused();
  await fill(page, "luigi", "luigi luigi luigi 123");
  await expect(page.getByText("It is only your user name or the name of the app.")).toBeVisible();
  expect(app.line.changes()).toBe(0);
  await fill(page, "luigi", "passwordpassword");
  await send(page);
  await expect(page.getByText("Too many people use this password. Choose another one.")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
});

for (const name of ["anna", "ANNA", "gone"]) {
  test(`a name that somebody has is said under its field: ${name}`, async ({ page }) => {
    await page.goto("/register");
    await fill(page, name);
    await send(page);
    await expect(page.getByText("This name is already used. Choose another one.")).toBeVisible();
    await expect(page.getByLabel("User name")).toBeFocused();
    await expect(page).toHaveURL("/register");
  });
}

test("who has chosen Italian finds the app in Italian", async ({ page, app }) => {
  await page.goto("/register");
  await page.getByRole("radio", { name: "IT" }).click();
  await page.getByLabel("Nome utente").fill("luigi");
  await page.getByLabel("Password", { exact: true }).fill(NEW);
  await page.getByRole("button", { name: "Crea l'account" }).click();
  await expect(page.getByRole("heading", { name: "Ciao, luigi" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ciao, luigi" })).toBeVisible();
  expect(await app.sql("SELECT ui_lang AS language FROM portfolio.app_user WHERE username = 'luigi'")).toEqual([{ language: "it" }]);
});

for (const where of ["before", "after the headers"] satisfies Cut[]) {
  test(`the answer gets lost once, ${where}: the first or the second press enters`, async ({ page, app }) => {
    await page.goto("/register");
    await fill(page, "luigi");
    app.line.cut(where, 1);
    await send(page);
    const [inside, lost] = [page.getByRole("heading", { name: "Hello, luigi" }), page.getByRole("alert").filter({ hasText: "There is no connection with the server." })];
    await expect(inside.or(lost)).toBeVisible();
    if (await lost.isVisible()) await send(page);
    await expect(inside).toBeVisible();
    expect(await app.sql("SELECT count(*)::int AS n FROM portfolio.app_user WHERE username = 'luigi'")).toEqual([{ n: 1 }]);
  });

  test(`the line is broken for some time, ${where}: the press after it enters`, async ({ page, app }) => {
    await page.goto("/register");
    await page.getByRole("radio", { name: "IT" }).click();
    await page.getByLabel("Nome utente").fill("luigi");
    await page.getByLabel("Password", { exact: true }).fill(NEW);
    app.line.cut(where);
    const press = page.getByRole("button", { name: "Crea l'account" });
    await press.click();
    await expect(page.getByRole("alert").filter({ hasText: "Non c'è connessione" })).toBeVisible();
    app.line.mend();
    await press.click();
    await expect(page.getByRole("heading", { name: "Ciao, luigi" })).toBeVisible();
  });
}

test("with the registration closed nobody new comes in, and the others sign in as before", async ({ page, context, app }) => {
  await page.goto("/register");
  await fill(page, "luigi");
  await app.sql("UPDATE auth.registration SET is_open = false");
  await send(page); // the form was already open
  await expect(page.getByRole("alert").filter({ hasText: "The registration is closed. Ask whoever runs the app to open it." })).toBeVisible();

  expect(await byHand(page, app, "register", "/register", { name: "luigi", password: NEW })).toMatchObject({ ok: false, error: { code: "registrationClosed" } });
  expect(await app.sql("SELECT 1 FROM portfolio.app_user WHERE username = 'luigi'")).toEqual([]);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Registration is closed" })).toBeVisible();
  await expect(page.getByLabel("User name")).toHaveCount(0);
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("link", { name: "Create one" })).toHaveCount(0);
  await enter(page, "anna", PASSWORD);
  await expect(page.getByRole("heading", { name: "Your collection" })).toBeVisible();

  await context.clearCookies();
  await signedIn(context, app, "mario");
  await page.goto("/settings#account");
  const saved = page.waitForResponse((answer) => answer.request().method() === "POST");
  await page.getByRole("switch", { name: "New accounts" }).click();
  await expect(page.getByText("Anyone who opens the app can create an account.")).toBeVisible();
  await saved; // the sentence changes at the press
  await context.clearCookies();
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Create one" })).toBeVisible();
});
