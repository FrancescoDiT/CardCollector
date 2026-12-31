import type { Browser, Page } from "@playwright/test";
import { byHand, enter, expect, NEW, PASSWORD, signedIn, test, WRONG, type App } from "./app.ts";
import type { Cut } from "./line.ts";

const CUTS = ["before", "after the headers"] satisfies Cut[];
const noConnection = (page: Page) => page.getByRole("alert").filter({ hasText: "There is no connection with the server." });
const attempts = (app: App, name: string, failed: number, wait: string | null) =>
  app.sql("UPDATE auth.credential SET failed_attempts = $2, blocked_until = now() + $3::interval WHERE user_id = (SELECT user_id FROM portfolio.app_user WHERE username = $1)", [name, failed, wait]);

/** Another device of the same person, that signs in on the login. */
async function elsewhere(browser: Browser, app: App, name: string) {
  const context = await browser.newContext({ baseURL: app.url, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1" });
  const page = await context.newPage();
  await page.goto("/login");
  await enter(page, name, PASSWORD);
  await expect(page.getByRole("heading", { name: "Your collection" })).toBeVisible();
  return page;
}

test.beforeEach(async ({ context, app }) => signedIn(context, app, "anna"));

// ---------- the name ----------

test("a new name asks for the password, and is in the whole page at once", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu of anna" }).click();
  await page.getByRole("menuitem", { name: "Your account" }).click();
  await expect(page).toHaveURL("/account");
  await expect(page.getByLabel("Current password")).toHaveCount(1); // of the other form
  await page.getByLabel("User name").fill("mario");
  const password = page.locator("#account-password");
  await password.fill(WRONG);
  await page.keyboard.press("Enter");
  await expect(page.getByText("The password is not correct.")).toBeVisible();
  await expect(password).toBeFocused();
  await password.fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page.getByText("This name is already used. Choose another one.")).toBeVisible();
  await expect(page.getByLabel("User name")).toBeFocused();
  await page.getByLabel("User name").fill("anna.two");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Profile saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu of anna.two" })).toBeVisible();
  await expect(password).toHaveCount(0);
});

test("after many wrong passwords the page says until when to wait, and after a hundred who can help", async ({ page, app }) => {
  await page.goto("/account");
  const field = page.locator("#password-current");
  await field.fill(PASSWORD);
  await page.getByLabel("New password").fill(NEW);
  const send = page.getByRole("button", { name: "Change the password" });
  await attempts(app, "anna", 6, "1 hour");
  await send.click();
  await expect(page.getByText(/Too many wrong passwords in a row\. You can try again after \d\d:\d\d\./)).toBeVisible();
  await attempts(app, "anna", 100, null);
  await send.click();
  await expect(page.getByText("Whoever runs the server can take the block away with a command, and the password stays the same.")).toBeVisible();
});

// ---------- the password ----------

const newPassword = async (page: Page) => {
  await page.locator("#password-current").fill(PASSWORD);
  await page.getByLabel("New password").fill(NEW);
};
const change = (page: Page) => page.getByRole("button", { name: "Change the password" }).click();
const changed = (page: Page) => page.getByText("Password changed. Your other devices are signed out.");

test("a new password signs out the other devices, and only it opens the account", async ({ page, browser, app }) => {
  const phone = await elsewhere(browser, app, "anna");
  await page.goto("/account");
  await expect(page.getByText("Safari on iPhone")).toBeVisible();
  await newPassword(page);
  await page.getByLabel("New password").fill(PASSWORD);
  await change(page);
  await expect(page.getByText("The new password is the same as the current one.")).toBeVisible();
  await page.getByLabel("New password").fill(NEW);
  await change(page);
  await expect(changed(page)).toBeVisible();
  await expect(page.locator("#password-current")).toHaveValue("");
  await expect(page.getByText("You are signed in only here.")).toBeVisible();
  await phone.goto("/account");
  await expect(phone).toHaveURL("/login?to=%2Faccount");
  await enter(phone, "anna", PASSWORD);
  await expect(phone.getByRole("alert").filter({ hasText: "User name or password not correct." })).toBeVisible();
  await enter(phone, "anna", NEW);
  await expect(phone).toHaveURL("/account");
  await phone.context().close();
});

for (const where of CUTS) {
  test(`the answer of a new password gets lost once, ${where}: the first or the second press says that it was changed`, async ({ page, app }) => {
    await page.goto("/account");
    await newPassword(page);
    app.line.cut(where, 1);
    await change(page);
    await expect(changed(page).or(noConnection(page))).toBeVisible();
    if (await noConnection(page).isVisible()) await change(page);
    await expect(changed(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test(`the line is broken for some time during a new password, ${where}: the press after it says that it was changed`, async ({ page, app }) => {
    await page.goto("/account");
    await newPassword(page);
    app.line.cut(where);
    await change(page);
    await expect(noConnection(page)).toBeVisible();
    await change(page); // the sign in that would tell gets no answer either
    await expect(noConnection(page)).toBeVisible();
    app.line.mend();
    await change(page);
    await expect(changed(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  });
}

test("a new password that never arrived is not said to be changed", async ({ page, app }) => {
  await page.goto("/account");
  await newPassword(page);
  app.line.drop();
  await change(page);
  await expect(noConnection(page)).toBeVisible();
  app.line.mend();
  await page.locator("#password-current").fill(WRONG);
  await change(page);
  await expect(page.getByText("The password is not correct.")).toBeVisible();
  await page.locator("#password-current").fill(PASSWORD);
  await change(page);
  await expect(changed(page)).toBeVisible();
});

test("when only the session has ended, a new password asks to sign in and is still there", async ({ page, app }) => {
  await page.goto("/account");
  await newPassword(page);
  await app.sql("DELETE FROM auth.session");
  await change(page);
  const window = page.getByRole("dialog", { name: "Your session has ended" });
  await window.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(window).toBeHidden();
  await change(page);
  await expect(changed(page)).toBeVisible();
});

// ---------- the sessions ----------

test("another device is signed out from the list, and stops at its next request", async ({ page, browser, app }) => {
  const phone = await elsewhere(browser, app, "anna");
  await page.goto("/account");
  const day = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/Rome" });
  await expect(page.getByText(`This browser, since ${day}`)).toBeVisible();
  await page.getByRole("button", { name: `Sign out Safari on iPhone, since ${day}` }).click();
  await expect(page.getByText("Safari on iPhone is signed out")).toBeVisible();
  await expect(page.getByText("You are signed in only here.")).toBeVisible();
  await phone.goto("/settings");
  await expect(phone).toHaveURL("/login?to=%2Fsettings");
  await phone.context().close();
});

test("a browser without a known name", async ({ page, app }) => {
  await app.sql("UPDATE auth.session SET browser = NULL, system = NULL");
  await page.goto("/account");
  await expect(page.getByText("Another browser")).toBeVisible();
});

// ---------- the deletion ----------

const remove = async (page: Page, password = PASSWORD) => {
  await page.getByRole("button", { name: "Delete the account" }).click();
  await page.getByRole("dialog").getByLabel("Current password").fill(password);
  await page.keyboard.press("Enter");
};
const press = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Delete the account" }).click();
const isClosed = async (app: App) => (await app.sql<{ closed: boolean }>("SELECT deleted_at IS NOT NULL AS closed FROM portfolio.app_user WHERE username = 'anna'"))[0]!.closed;

test("a deleted account is closed everywhere, and its data stay", async ({ page, browser, app }) => {
  const phone = await elsewhere(browser, app, "anna");
  const rows = "SELECT (SELECT count(*)::int FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = 'anna') AS holdings, (SELECT count(*)::int FROM portfolio.collection JOIN portfolio.app_user USING (user_id) WHERE username = 'anna') AS collections";
  const before = await app.sql(rows);
  await page.goto("/account");
  await remove(page, WRONG);
  const window = page.getByRole("dialog", { name: "Delete the account?" });
  await expect(window).toContainText("Your data are not erased. They stay with the administrator, who can:");
  await expect(window).toContainText("24 copies, 4 collections");
  await expect(window.getByText("The password is not correct.")).toBeVisible();
  expect(await isClosed(app)).toBe(false);
  await window.getByLabel("Current password").fill(PASSWORD);
  await press(page);
  await expect(page).toHaveURL("/login?closed=yes");
  await expect(page.getByText("The account is closed.")).toBeVisible();
  expect(await isClosed(app)).toBe(true);
  expect(await app.sql(rows)).toEqual(before);

  await phone.goto("/account");
  await expect(phone).toHaveURL("/login?to=%2Faccount");
  await phone.context().close();
  await enter(page, "anna", PASSWORD);
  await expect(page.getByRole("alert").filter({ hasText: "User name or password not correct." })).toBeVisible();
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("User name").fill("anna");
  await page.getByLabel("Password", { exact: true }).fill(NEW);
  await page.getByRole("button", { name: "Create the account" }).click();
  await expect(page.getByText("This name is already used. Choose another one.")).toBeVisible();
});

for (const where of CUTS) {
  test(`the answer of a deletion gets lost once, ${where}: the first or the second press ends on the login`, async ({ page, app }) => {
    await page.goto("/account");
    app.line.cut(where, 1);
    await remove(page);
    const login = page.getByText("The account is closed. If the password was wrong, it is still open.");
    await expect(login.or(noConnection(page))).toBeVisible();
    if (await noConnection(page).isVisible()) await press(page);
    await expect(login).toBeVisible();
    expect(await isClosed(app)).toBe(true);
  });

  test(`the line is broken for some time during a deletion, ${where}: the press after it ends on the login`, async ({ page, app }) => {
    await page.goto("/account");
    app.line.cut(where);
    await remove(page);
    await expect(noConnection(page)).toBeVisible();
    app.line.mend();
    await press(page);
    await expect(page.getByText("The account is closed. If the password was wrong, it is still open.")).toBeVisible();
    expect(await isClosed(app)).toBe(true);
  });
}

test("when only the session has ended, the deletion goes on with the same press", async ({ page, app }) => {
  await page.goto("/account");
  await app.sql("DELETE FROM auth.session");
  await remove(page);
  await expect(page).toHaveURL("/login?closed=yes");
  expect(await isClosed(app)).toBe(true);
});

test("the administrator reads why there is no deletion, and a request sent by hand changes nothing", async ({ page, context, app }) => {
  await signedIn(context, app, "mario");
  await page.goto("/account");
  await expect(page.getByText("The account of the administrator cannot be deleted.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete the account" })).toHaveCount(0);
  expect(await byHand(page, app, "deleteAccount", "/account", { password: PASSWORD })).toMatchObject({ ok: false, error: { code: "administratorStays" } });
  expect(await app.sql("SELECT 1 AS open FROM portfolio.app_user JOIN auth.session USING (user_id) WHERE username = 'mario' AND deleted_at IS NULL")).toEqual([{ open: 1 }]);
});
