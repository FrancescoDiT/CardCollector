import { enter, expect, NAME, PASSWORD, signedIn, test, WRONG } from "./app.ts";

test("without a session a page leads to the login, and its answer has nothing of anybody", async ({ page, app }) => {
  await page.goto("/settings?game=magic");
  await expect(page).toHaveURL("/login?to=%2Fsettings%3Fgame%3Dmagic");
  await page.goto("/account");
  await expect(page).toHaveURL("/login?to=%2Faccount");
  for (const address of ["/", "/settings", "/account"]) {
    const answer = await fetch(`http://127.0.0.1:${app.line.port}${address}`, { redirect: "manual" });
    expect(answer.status).toBe(307);
    expect(await answer.text()).not.toMatch(/mario|anna/);
  }
});

test("after the login the page that was asked for is open, with what is in its address", async ({ page }) => {
  await page.goto("/settings?game=magic&q=two+words");
  await expect(page).toHaveURL(/\/login\?to=/);
  await enter(page, "anna", PASSWORD);
  await expect(page).toHaveURL("/settings?game=magic&q=two+words");
  await expect(page.getByRole("button", { name: "Menu of anna" })).toBeVisible();
});

for (const to of ["//example.org/", "https://example.org/", "/\\example.org", "/\n/example.org", "javascript:alert(1)"]) {
  test(`the login never leads to another site: ${JSON.stringify(to)}`, async ({ page }) => {
    await page.goto(`/login?${new URLSearchParams({ to })}`);
    await enter(page, "anna", PASSWORD);
    await expect(page.getByRole("heading", { name: "Your collection" })).toBeVisible();
    await expect(page).toHaveURL("/");
  });
}

test("a name that does not exist, a wrong password and a closed account get the same sentence", async ({ page, app }) => {
  await page.goto("/login");
  const sentence = page.getByRole("alert").filter({ hasText: "User name or password not correct." });
  await app.sql("UPDATE auth.credential SET failed_attempts = 4 WHERE user_id = (SELECT user_id FROM portfolio.app_user WHERE username = 'mario')");
  for (const [name, password] of [["nobody", PASSWORD], ["anna", WRONG], ["gone", PASSWORD], ["mario", WRONG], ["mario", PASSWORD]] as const) { // the last one has to wait
    await enter(page, name, password);
    await expect(sentence).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("");
    await expect(sentence).toBeHidden();
  }
  await expect(page).toHaveURL("/login");
});

test("an empty field is said before anything is sent, and the keyboard goes there", async ({ page, app }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel("User name")).toBeFocused();
  await expect(page.getByText("Write your user name")).toBeVisible();
  await expect(page.getByText("Write your password")).toBeVisible();
  expect(app.line.changes()).toBe(0);
});

test("only with the keyboard, also the button that shows the password", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("User name").focus();
  await page.keyboard.type("anna");
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  const field = page.getByLabel("Password", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Show the password" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(field).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Hide the password" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Your collection" })).toBeVisible();
});

for (const pressed of ["after", "before"] as const) {
  test(`a password manager can fill the login before the page is ready, and the press comes ${pressed}`, async ({ page, app }) => {
    let ready = () => {};
    const scripts = new Promise<void>((done) => { ready = done; });
    await page.route("**/*.js", async (route) => { await scripts; await route.continue(); });
    await page.goto("/login", { waitUntil: "commit" });
    const [name, password, press] = [page.getByLabel("User name"), page.getByLabel("Password", { exact: true }), page.getByRole("button", { name: "Sign in" })];
    await expect(name).toHaveAttribute("autocomplete", "username");
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await name.fill("anna");
    await password.fill(PASSWORD);
    if (pressed === "before") await press.click({ noWaitAfter: true });
    ready();
    await page.waitForLoadState("load");
    if (pressed === "after") {
      await page.waitForFunction(() => Object.keys(document.querySelector("form")!).some((key) => key.startsWith("__reactProps")));
      await press.click();
    }
    await expect(page.getByRole("heading", { name: "Your collection" })).toBeVisible();
    expect(app.line.changes()).toBe(1);
  });
}

test("a forgotten password is a sentence, and the name that was typed stays", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("User name").fill("anna");
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Whoever runs the server can set a new password" })).toBeVisible();
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByLabel("User name")).toHaveValue("anna");
});

test("the language changes at once, and stays after a reload", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("radio", { name: "IT" }).click();
  await expect(page.getByRole("heading", { name: "Accedi" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Accedi" })).toBeVisible();
  await page.getByRole("link", { name: "Registrati" }).click();
  await expect(page.getByRole("heading", { name: "Crea il tuo account" })).toBeVisible();
});

test("opened with a name that is not in APP_ORIGIN, it says why nobody can sign in", async ({ page, app }) => {
  const address = `http://${NAME}:${app.line.port}`;
  await page.goto(`${address}/login`);
  await enter(page, "anna", PASSWORD);
  await expect(page.getByRole("alert").filter({ hasText: `The app is open at ${address}, and from this address it accepts no changes.` })).toBeVisible();
});

test("somebody else signs in while a person is signed in, at the first press", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await page.goto("/login?to=/settings");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await enter(page, "mario", PASSWORD);
  await expect(page).toHaveURL("/settings");
  await expect(page.getByRole("button", { name: "Menu of mario" })).toBeVisible();
  expect(app.line.changes()).toBe(1);
});

test("after a sign out the login has the look and the language of the person, and nothing else", async ({ page, context, app }) => {
  await signedIn(context, app, "anna");
  await page.goto("/settings?game=magic");
  await page.getByRole("button", { name: "Back to defaults" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.getByRole("radio", { name: "Dark" }).check({ force: true });
  await page.getByRole("radio", { name: "Italiano" }).click();
  await expect(page.getByRole("heading", { name: "Impostazioni" })).toBeVisible();
  await page.getByRole("button", { name: "Menu di anna" }).click();
  await page.getByRole("menuitem", { name: "Esci" }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { name: "Accedi" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await expect(page.getByLabel("Nome utente")).toHaveValue("");
  await expect(page.locator("body")).not.toContainText(/anna|Annulla|Undo/);
  await page.goBack(); // to the page of the person, which asks for the login again
  await expect(page).toHaveURL(/\/login\?to=/);
});
