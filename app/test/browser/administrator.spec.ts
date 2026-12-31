import { byHand, enter, expect, PASSWORD, signedIn, test, WRONG } from "./app.ts";

test("the administrator closes the registration and opens it again", async ({ page, context, app }) => {
  await signedIn(context, app, "mario");
  await page.goto("/settings#account");
  const registration = page.getByRole("switch", { name: "New accounts" });
  await expect(registration).toBeChecked();
  for (const open of [false, true]) {
    await registration.click();
    await expect(registration).toBeChecked({ checked: open });
    await expect.poll(() => app.sql("SELECT is_open AS open FROM auth.registration")).toEqual([{ open }]);
    await page.reload();
    await expect(registration).toBeChecked({ checked: open });
  }
});

test("the administrator closes an account: its browsers are signed out, and its row goes away", async ({ page, context, browser, app }) => {
  await signedIn(context, app, "mario");
  const theirs = await browser.newContext({ baseURL: app.url });
  await signedIn(theirs, app, "anna");
  const other = await theirs.newPage();
  await other.goto("/settings");

  await page.goto("/settings#account");
  const rows = page.locator("#account li");
  await expect(rows).toHaveCount(2); // not the deleted one
  await expect(rows.nth(0)).toContainText("anna");
  await expect(rows.nth(1)).toContainText("Administrator, since");
  await expect(rows.nth(1).getByRole("button")).toHaveCount(0);
  await page.getByRole("button", { name: "Close the account of anna" }).click();
  const window = page.getByRole("dialog", { name: "Close the account of anna?" });
  await expect(window).toContainText("signed out everywhere");
  await expect(window).toContainText("From the panel of the deleted users you can give the account back, or erase it for good.");
  const password = window.getByLabel("Current password");
  await password.fill(WRONG);
  await page.keyboard.press("Enter");
  await expect(window.getByText("The password is not correct.")).toBeVisible();
  await password.fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(window).toBeHidden();
  await expect(page.getByText("The account of anna is closed")).toBeVisible();
  await expect(rows).toHaveCount(1);

  // The page that is open hears it at the next press, and the small window cannot open an account that is closed.
  await other.getByRole("button", { name: "Hide the values" }).click();
  const ended = other.getByRole("dialog", { name: "Your session has ended" });
  await ended.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await other.keyboard.press("Enter");
  await expect(ended.getByText("User name or password not correct.")).toBeVisible();
  await other.goto("/account");
  await expect(other).toHaveURL("/login?to=%2Faccount");
  await enter(other, "anna", PASSWORD);
  await expect(other.getByRole("alert").filter({ hasText: "User name or password not correct." })).toBeVisible();
  await theirs.close();
});

test("an account closed meanwhile in another window is said, and too many wrong passwords too", async ({ page, context, app }) => {
  await signedIn(context, app, "mario");
  await page.goto("/settings#account");
  await page.getByRole("button", { name: "Close the account of anna" }).click();
  const window = page.getByRole("dialog");
  await window.getByLabel("Current password").fill(PASSWORD);
  await app.sql("UPDATE auth.credential SET failed_attempts = 6, blocked_until = now() + interval '1 hour' WHERE user_id = (SELECT user_id FROM portfolio.app_user WHERE username = 'mario')");
  await page.keyboard.press("Enter");
  await expect(window.getByText("Too many wrong passwords in a row. You can try again after")).toBeVisible();
  await app.sql("UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE username = 'anna'");
  await page.keyboard.press("Enter");
  await expect(page.getByText("It is no longer there. Maybe it was removed in another window.")).toBeVisible();
  await expect(window).toBeHidden();
  await expect(page.locator("#account li")).toHaveCount(1);
});

test("for everybody else there is no switch and no list, also with a request sent by hand", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await page.goto("/settings#account");
  await expect(page.getByRole("link", { name: "Open your account" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#account")).not.toContainText(/New accounts|mario|Close the account/);
  const [mario] = await app.sql<{ id: string }>("SELECT user_id AS id FROM portfolio.app_user WHERE username = 'mario'");
  for (const [name, input] of [["closeAccount", { userId: mario!.id, password: PASSWORD }], ["setRegistration", { open: false }]] as const) {
    expect(await byHand(page, app, name, "/settings", input)).toMatchObject({ ok: false, error: { code: "notFound" } });
  }
  expect(await app.sql("SELECT is_open AS open, (SELECT count(*)::int FROM portfolio.app_user WHERE deleted_at IS NULL) AS accounts FROM auth.registration")).toEqual([{ open: true, accounts: 2 }]);
});
