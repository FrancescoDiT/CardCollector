// The panel of the deleted users, and the files of a deleted account with real requests: only the administrator receives them, and no browser keeps them (WU-53, steps 6 and 8).
import type { Page } from "@playwright/test";
import sharp from "sharp";
import { enter, expect, PASSWORD, signedIn, test, WRONG, type App } from "./app.ts";

/** The two people of the database have a session, whose token is their name. */
const by = (app: App, name: string | null, path: string, body?: Buffer) => {
  const url = `http://127.0.0.1:${app.line.port}`;
  const headers = { ...(name && { Cookie: `cardcollector-session=${name}` }), ...(body && { Origin: url }) };
  return fetch(`${url}/api${path}`, { headers, ...(body && { method: "POST", body: new Uint8Array(body) }) });
};
/** Adds a photo as its owner does, and answers with its id. */
async function photoOf(app: App, name: string) {
  const [holding] = await app.sql<{ id: string }>("SELECT min(holding_id)::text AS id FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = $1", [name]);
  const blue = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#2f4d7d" } }).jpeg().toBuffer();
  const answer = await by(app, name, `/photos?holdingId=${holding!.id}&uploadId=${crypto.randomUUID()}`, blue);
  return ((await answer.json()) as { data: { photo: { photoId: string } } }).data.photo.photoId;
}

test("the photos and the two files of a deleted account arrive only to the administrator", async ({ app }) => {
  const [hers, his] = [await photoOf(app, "anna"), await photoOf(app, "mario")];
  const [anna] = await app.sql<{ id: string }>("SELECT user_id::text AS id FROM portfolio.app_user WHERE username = 'anna'");
  const of = (userId: string, photoId = hers) => [`/photos/${photoId}/small`, `/photos/${photoId}/large`, "/export/everything", "/export/cards"].map((path) => `/deleted-users/${userId}${path}`);
  const statuses = async (name: string | null, paths: string[]) => {
    const all = [];
    for (const path of paths) all.push((await by(app, name, path)).status);
    return all;
  };
  expect(await statuses("mario", of(anna!.id))).toEqual([404, 404, 404, 404]); // the account is open

  await app.sql("INSERT INTO portfolio.app_user (username) VALUES ('luca')");
  await app.sql("INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT sha256('luca'), user_id, now() + interval '1 day' FROM portfolio.app_user WHERE username = 'luca'");
  await app.sql("UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE user_id = $1", [anna!.id]);
  const files = [["image/jpeg", null], ["image/jpeg", null], ["application/json; charset=utf-8", "json"], ["text/csv; charset=utf-8", "csv"]] as const;
  for (const [i, path] of of(anna!.id).entries()) {
    const [type, ending] = files[i]!;
    const answer = await by(app, "mario", path);
    expect([answer.status, ...["content-type", "cache-control", "x-content-type-options"].map((name) => answer.headers.get(name))]).toEqual([200, type, "private, no-store", "nosniff"]);
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (ending) expect(answer.headers.get("content-disposition")).toMatch(new RegExp(`^attachment; filename="cardcollector-anna-\\d{4}-\\d\\d-\\d\\d\\.${ending}"$`));
    else expect((await sharp(bytes).metadata()).format).toBe("jpeg");
  }

  expect(await statuses("luca", of(anna!.id))).toEqual([404, 404, 404, 404]); // signed in, and not the administrator
  expect(await statuses("anna", of(anna!.id))).toEqual([401, 401, 401, 401]);
  expect(await statuses(null, of(anna!.id))).toEqual([401, 401, 401, 401]);
  expect(await statuses("mario", of(anna!.id, his).slice(0, 2))).toEqual([404, 404]); // a photo of somebody else
  expect(await statuses("mario", [`/deleted-users/abc/export/cards`, `/deleted-users/${anna!.id}/photos/${hers}/huge`])).toEqual([404, 404]);
  expect(await statuses("mario", [`/photos/${hers}/small`])).toEqual([404]); // and the normal address never has the ones of others
});

/** The page of gone, whose account is closed in the database of the tests, opened from the list. */
async function openGone(page: Page, app: App) {
  await signedIn(page.context(), app, "mario");
  await page.goto("/deleted-users");
  await page.getByRole("link", { name: /^gone/ }).click();
  await expect(page.getByRole("heading", { name: "gone", level: 1 })).toBeVisible();
}
const row = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });
const GONE = "This account was reactivated or erased meanwhile in another window";

test("the administrator looks at everything that a closed account left, and can change nothing", async ({ page, app }) => {
  await signedIn(page.context(), app, "mario");
  await page.goto("/");
  await page.getByRole("button", { name: "Menu of mario" }).click();
  await page.getByRole("menuitem", { name: "Deleted users" }).click();
  await expect(page).toHaveURL("/deleted-users");
  const gone = page.getByRole("main").getByRole("listitem");
  await expect(gone).toHaveCount(1); // anna is open
  await expect(gone).toContainText(/Closed on .*29 copies/);
  await gone.getByRole("link").click();

  await expect(page.getByRole("heading", { name: "gone", level: 1 })).toBeVisible();
  await expect(page.getByText(/^Opened on .* Closed on /)).toBeVisible();
  const area = page.getByRole("main");
  await expect(area.locator("dl")).toContainText("Copies29");
  await expect(area.locator("dl")).toContainText("1 copy without a price is not counted");
  await expect(row(page, "Dark Magician").filter({ hasText: "LDD-I005" })).toContainText("Grey"); // the code of an Italian copy, and its collection
  await expect(area.getByRole("img", { name: /^Photo 1 of Dark Magician/ })).toBeVisible();
  await expect(area.locator("table a[href^='/cards']")).toHaveCount(0); // the page of a card has the copies of who is signed in
  await expect(area.getByRole("button")).toHaveText(["Export", "Reactivate", "Erase for good", "Estimate"]);

  await page.getByRole("searchbox", { name: "Search these cards" }).fill("dark magician");
  await expect(area.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("searchbox").fill("nothing like this");
  await expect(page.getByText("No card found")).toBeVisible();
  await page.getByRole("button", { name: "Clear the search" }).last().click();
  await expect(row(page, "Sephiroth")).toBeVisible();

  await page.getByRole("radio", { name: "Movements" }).click();
  await expect(row(page, "Sale")).toContainText("−1");
  await page.getByRole("radio", { name: "Collections" }).click();
  await expect(area.getByRole("listitem").filter({ hasText: "The ones to find" })).toContainText(/^Grey list.*Created on .*\d of 4$/);
  await expect(area.getByRole("listitem").filter({ hasText: "Grey 151" })).toContainText("Completes 151");
  await page.reload(); // the view is in the address, and the game of the header takes nothing away
  await expect(page).toHaveURL(/view=collections/);
  const made = area.getByRole("listitem").filter({ hasText: "Created on" });
  await expect(made).toHaveCount(5); // four collections and a custom set
  const all = await made.allInnerTexts();
  await page.getByRole("radio", { name: "Magic" }).click();
  await expect(page).toHaveURL(/game=magic/);
  await page.waitForLoadState("networkidle");
  expect(await made.allInnerTexts()).toEqual(all);
  await expect(area.locator("dl")).toContainText("Copies29");

  for (const [item, ending] of [["Complete copy, without the photos (JSON)", "json"], ["Table of the cards (CSV)", "csv"]] as const) {
    await page.getByRole("button", { name: "Export" }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: item }).click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`^cardcollector-gone-\\d{4}-\\d\\d-\\d\\d\\.${ending}$`));
  }
});

test("a reactivated account leaves the panel, also for Back, and its person signs in again", async ({ page, browser, app }) => {
  await openGone(page, app);
  await page.getByRole("button", { name: "Reactivate" }).click();
  const window = page.getByRole("alertdialog", { name: "Reactivate the account of gone?" });
  await expect(window).toContainText("the address of the calendar has to be created again");
  await window.getByRole("button", { name: "Reactivate" }).click();
  await expect(page.getByText("gone can sign in again")).toBeVisible();
  await expect(page).toHaveURL("/deleted-users");
  await expect(page.getByText("No account is closed")).toBeVisible();
  await page.goBack(); // the list that was open before the page of the account
  await expect(page.getByText("No account is closed")).toBeVisible();
  await expect(page.getByRole("link", { name: /^gone/ })).toHaveCount(0);

  const theirs = await browser.newContext({ baseURL: app.url });
  const other = await theirs.newPage();
  await other.goto("/login");
  await enter(other, "gone", PASSWORD);
  await expect(other.getByRole("heading", { name: "Your collection", level: 1 })).toBeVisible();
  await theirs.close();
});

test("the erasure asks for the password every time, and a window that was still open says what happened", async ({ page, app }) => {
  const second = await page.context().newPage();
  await openGone(page, app);
  await openGone(second, app);
  const third = await page.context().newPage();
  await openGone(third, app);
  await page.getByRole("button", { name: "Erase for good" }).click();
  const window = page.getByRole("dialog", { name: "Erase the account of gone for good?" });
  await expect(window).toContainText("Profile, 29 copies,");
  await expect(window).toContainText("for about 12 more months");
  const password = window.getByLabel("Your password");
  await expect(password).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(window.getByText("Write your password")).toBeVisible();
  await password.fill(WRONG);
  await page.keyboard.press("Enter");
  await expect(window.getByText("The password is not correct.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(window).toBeHidden();
  await page.getByRole("button", { name: "Erase for good" }).click();
  await expect(password).toHaveValue("");
  await password.fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page.getByText("The account of gone is erased for good")).toBeVisible();
  await expect(page).toHaveURL("/deleted-users");
  await expect(page.getByText("No account is closed")).toBeVisible();
  expect(await app.sql("SELECT count(*)::int AS n FROM portfolio.app_user WHERE username = 'gone'")).toEqual([{ n: 0 }]);

  // One hears it from a press, the other one from a view that is opened.
  await second.getByRole("button", { name: "Reactivate" }).click();
  await second.getByRole("alertdialog").getByRole("button", { name: "Reactivate" }).click();
  await third.getByRole("radio", { name: "Movements" }).click();
  for (const late of [second, third]) {
    await expect(late.getByText(GONE)).toBeVisible();
    await expect(late).toHaveURL("/deleted-users");
    await expect(late.getByText("No account is closed")).toBeVisible();
  }
});

test("a page of a long list that comes too late says what happened, and the chosen game stays", async ({ page, app }) => {
  await app.sql(`
    INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
    SELECT user_id, variant_id, 'de', condition FROM portfolio.app_user, catalog.printing_variant, unnest('{MT,NM,EX}'::text[]) condition WHERE username = 'gone' LIMIT 80`);
  await app.sql("INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', current_date - 400 FROM portfolio.holding WHERE lang_code = 'de'");
  await openGone(page, app);
  await page.getByRole("radio", { name: "Magic" }).click();
  await expect(page).toHaveURL(/game=magic/);
  await expect(page.locator("tbody tr")).toHaveCount(60);
  await app.sql("UPDATE portfolio.app_user SET deleted_at = NULL WHERE username = 'gone'");
  await page.locator("tbody tr").last().scrollIntoViewIfNeeded();
  await expect(page.getByText(GONE)).toBeVisible();
  await expect(page).toHaveURL("/deleted-users?game=magic");
  await expect(page.getByText("No account is closed")).toBeVisible();
});

test("for everybody else, and for an account that is open, the panel is a page that does not exist", async ({ page, app }) => {
  await signedIn(page.context(), app, "anna");
  await page.goto("/nowhere");
  const words = await page.getByRole("main").innerText();
  expect(words).toContain("This page does not exist");
  const lost = async (address: string) => {
    await page.goto(address);
    await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
    await expect(page.getByText(words.split("\n").filter(Boolean)[1]!)).toBeVisible();
  };
  for (const address of ["/deleted-users", "/deleted-users/3", "/deleted-users/x"]) await lost(address);
  await page.getByRole("button", { name: "Menu of anna" }).click();
  await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Deleted users" })).toHaveCount(0);

  await signedIn(page.context(), app, "mario");
  for (const address of ["/deleted-users/2", "/deleted-users/999999", "/deleted-users/x"]) await lost(address);
});
