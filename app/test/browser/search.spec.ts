// The search of everything: from the keyboard and from its button, what it finds, what Enter opens, and the last things opened.
import type { Page } from "@playwright/test";
import { findVersion } from "../database/catalogue.ts";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

/** The page is seen a moment before React hears its buttons and the keys. The bell asks its number only after that. */
async function goTo(page: Page, address: string) {
  const heard = page.waitForResponse(/notices\.unread/);
  await page.goto(address);
  await heard;
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
}
async function open(page: Page, app: App, address = "/", who: "mario" | "anna" = "mario") {
  await signedIn(page.context(), app, who);
  await goTo(page, address);
}
const panel = (page: Page) => page.getByRole("dialog", { name: "Search everything" });
const field = (page: Page) => panel(page).getByRole("combobox");
const results = (page: Page, group: string) => panel(page).getByRole("group", { name: group, exact: true }).getByRole("option");
const marked = (page: Page) => panel(page).getByRole("option", { selected: true });
const title = (page: Page, name: string) => page.getByRole("heading", { name, level: 1 });

/** The page of a card, open on one of its versions. */
async function pageOf(app: App, ...card: Parameters<typeof findVersion>) {
  const { text, values } = findVersion(...card);
  const [{ printingId, variantId }] = (await app.sql<{ printingId: string; variantId: string }>(text, values)) as [{ printingId: string; variantId: string }];
  return `/cards/${printingId}?variant=${variantId}`;
}

// ---------- opening and closing ----------

test("the keys open and close it, and not over another window or while somebody writes", async ({ page, app }) => {
  await open(page, app, "/cards");
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(panel(page)).toBeHidden();
  await page.keyboard.press("/");
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();

  const list = page.getByRole("searchbox", { name: "Search by name or code" });
  await list.fill("4");
  await list.press("/");
  await expect(list).toHaveValue("4/");
  await expect(panel(page)).toBeHidden();
  await list.press("Meta+k"); // the combination works in a field too, and gives the keyboard back to it
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(list).toBeFocused();

  await goTo(page, "/collections");
  await page.getByRole("button", { name: "New collection" }).first().click();
  const other = page.getByRole("dialog");
  await expect(other).toBeVisible();
  await page.keyboard.press("Control+k");
  await other.press("/");
  await expect(panel(page)).toBeHidden();
  await expect(other).toHaveCount(1);
});

test("it opens right after a press on a button that is off by now", async ({ page, app }) => {
  await open(page, app, await pageOf(app, "RA05-EN057", "first", { rarity: "Secret Rare" }));
  const more = page.getByRole("button", { name: "Add 1 more copy to Blue wanted" });
  for (let press = 0; press < 5 && (await more.getAttribute("aria-disabled")) !== "true"; press++) await more.click();
  await expect(more).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
});

test("an open menu gives way to it, and the list of the bell does not follow to another page", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("button", { name: "Menu of mario" }).click();
  await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
  await expect(page.getByRole("menu")).toBeHidden();
  await page.keyboard.type("wish");
  await page.keyboard.press("Enter");
  await expect(title(page, "Wishlist")).toBeVisible();

  await page.getByRole("button", { name: /^News/ }).click();
  const bell = page.locator("[data-slot=popover-content]");
  await expect(bell).toBeVisible();
  await page.keyboard.press("Control+k");
  await field(page).fill("history");
  await page.keyboard.press("Enter");
  await expect(title(page, "History")).toBeVisible();
  await expect(bell).toBeHidden();
  await page.goBack();
  await expect(title(page, "Wishlist")).toBeVisible();
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
  await expect(bell).toBeHidden();
});

test("Back closes it, so it does not stay over another page", async ({ page, app }) => {
  await open(page, app, "/history");
  await page.getByRole("link", { name: "Wishlist" }).first().click();
  await expect(title(page, "Wishlist")).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
  await page.goBack();
  await expect(title(page, "History")).toBeVisible();
  await expect(panel(page)).toBeHidden();
});

test("while it goes away it opens nothing more: not with the second press of two, nor with an Enter that Escape has cancelled", async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" }); // without the motion it is gone at once
  await open(page, app);
  await page.keyboard.press("Control+k");
  await results(page, "Actions").filter({ hasText: "Hide the values" }).dblclick();
  await expect(panel(page)).toBeHidden();
  const hidden = () => app.sql("SELECT ui_settings -> 'hideValues' AS hidden FROM portfolio.app_user WHERE username = 'mario'");
  await expect.poll(hidden).toEqual([{ hidden: true }]);
  await page.waitForLoadState("networkidle");
  expect(await hidden()).toEqual([{ hidden: true }]);

  const escaped = Promise.withResolvers<void>();
  await page.route(/catalogue\.everything/, async (route) => { await escaped.promise; await route.continue().catch(() => undefined); });
  await page.keyboard.press("Control+k");
  await field(page).fill("sephiroth");
  const asked = page.waitForRequest(/catalogue\.everything/);
  await page.keyboard.press("Enter");
  await asked;
  await page.keyboard.press("Escape");
  escaped.resolve();
  await expect(panel(page)).toBeHidden();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL("/");
});

// ---------- what it finds ----------

test("owned cards come before the others, and the exact code before everything", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  await field(page).fill("charizard");
  await expect(results(page, "Your cards").first()).toContainText("Charizard ex");
  await expect(results(page, "Cards you do not have").first()).toBeVisible();
  await expect(panel(page).getByRole("status")).toHaveText(/^\d+ results$/);
  await expect(panel(page).getByRole("option")).toHaveCount(Number((await panel(page).getByRole("status").textContent())!.split(" ")[0]));
  await accessible(page);

  await field(page).fill("LOB-005");
  await expect(marked(page)).toContainText("Dark Magician");
  await expect(marked(page)).toContainText("4 copies");
  await page.keyboard.press("Enter");
  await expect(title(page, "Dark Magician")).toBeVisible();
});

test("two cells copied from a spreadsheet are words like the others", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  await field(page).fill("LOB-005\tDark Magician");
  await expect(results(page, "Your cards")).toHaveCount(1);
  await expect(marked(page)).toContainText("Dark Magician");
});

test("sets, custom sets, collections and saved filters are found by their name, and nothing at all is said", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  await field(page).fill("blue");
  await expect(results(page, "Sets")).toContainText("Legend of Blue Eyes White Dragon");
  await expect(results(page, "Custom sets")).toContainText("4 cards");
  await expect(results(page, "Collections")).toHaveCount(4);
  await expect(results(page, "Saved filters")).toContainText("Blue box, Italian");
  await field(page).fill("nothing has this name");
  await expect(panel(page).getByRole("status")).toHaveText('Nothing found for "nothing has this name"');
  await expect(panel(page).getByRole("option")).toHaveCount(0);
  await field(page).fill("blue list");
  await expect(marked(page)).toContainText("Blue list");
  await page.keyboard.press("Enter");
  await expect(title(page, "Blue list")).toBeVisible();
});

test("with more owned cards than it shows, it opens the list with the same words", async ({ page, app }) => {
  await open(page, app, "/cards?view=table&sort=name");
  await page.keyboard.press("Control+k");
  await field(page).fill("a");
  const all = panel(page).getByRole("option", { name: /^Show all \d+ cards$/ });
  const n = /\d+/.exec((await all.textContent())!)![0];
  await expect(results(page, "Your cards")).toHaveCount(7);
  await all.click();
  await expect(page).toHaveURL("/cards?q=a&sort=name&view=table"); // the order and the view stay
  await expect(page.getByRole("status").filter({ hasText: `${n} different cards` })).toBeVisible();
});

test("a page is found by its name in both languages and by other words, and the panel of the deleted users only by the administrator", async ({ page, app, browser }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  for (const [words, name] of [["espansioni", "Sets"], ["analitiche", "Analytics"], ["csv", "Import a file"], ["add cards", "Add cards"], ["utenti eliminati", "Deleted users"]] as const) {
    await field(page).fill(words);
    await expect(results(page, "Pages").filter({ hasText: name })).toBeVisible();
  }
  const other = await browser.newContext({ baseURL: app.url });
  const anna = await other.newPage();
  await open(anna, app, "/", "anna");
  await anna.keyboard.press("Control+k");
  await expect(results(anna, "Pages").filter({ hasText: "Settings" })).toBeVisible();
  await expect(results(anna, "Pages").filter({ hasText: "Deleted users" })).toBeHidden();
  await field(anna).fill("deleted");
  await expect(panel(anna).getByRole("status")).toHaveText(/Nothing found/);
  await other.close();
});

// ---------- Enter and the requests ----------

test("Enter opens a result of the words in the field, never of the word before", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  await field(page).fill("magician");
  await expect(marked(page)).toContainText("Dark Magician");
  await page.route(/catalogue\.everything/, async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue(); });
  await field(page).fill("sephiroth");
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible(); // the answer to these words is not here yet
  await expect(title(page, "Sephiroth, Fabled SOLDIER")).toBeVisible();
});

test("there is one request for a pause in typing, and the one before is cancelled", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  const asked: string[] = [];
  const cancelled: string[] = [];
  const queryOf = (url: string) => (JSON.parse(new URL(url).searchParams.get("input")!) as { query: string }).query;
  page.on("request", (request) => { if (request.url().includes("catalogue.everything")) asked.push(queryOf(request.url())); });
  page.on("requestfailed", (request) => { if (request.url().includes("catalogue.everything")) cancelled.push(queryOf(request.url())); });
  await page.route(/catalogue\.everything/, async (route) => { await new Promise((done) => setTimeout(done, 700)); await route.continue().catch(() => undefined); });
  await field(page).pressSequentially("magi", { delay: 10 });
  await expect.poll(() => asked).toEqual(["magi"]);
  await field(page).pressSequentially("cian", { delay: 10 });
  await expect(marked(page)).toContainText("Dark Magician");
  expect(asked).toEqual(["magi", "magician"]);
  expect(cancelled).toEqual(["magi"]);
});

test("the arrows choose, also among what is found at once", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  await field(page).fill("settings");
  await expect(panel(page).getByRole("status")).toHaveText("1 result");
  await field(page).fill("magic");
  await expect(results(page, "Actions").filter({ hasText: "Show only Magic" })).toBeVisible();
  await expect(panel(page).getByRole("status")).toHaveText(/results/);
  await page.keyboard.press("ArrowUp"); // from the first one to the last one
  await expect(marked(page)).toHaveText("Show only Magic");
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeHidden();
  await expect(page).toHaveURL("/?game=magic");
});

test("without a connection it says so, and tries again", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Control+k");
  await expect(results(page, "Saved filters")).toHaveCount(1);
  app.line.drop();
  await field(page).fill("magician");
  await expect(panel(page).getByRole("alert")).toBeVisible();
  app.line.mend();
  await panel(page).getByRole("button", { name: "Try again" }).click();
  await expect(marked(page)).toContainText("Dark Magician");
});

// ---------- the list of the cards that is open ----------

test("a saved filter chosen while the list is open is the filter of the list, also right after another choice", async ({ page, app }) => {
  await app.sql("INSERT INTO portfolio.saved_filter (user_id, name, criteria) SELECT user_id, 'Only English', $1 FROM portfolio.app_user WHERE username = 'mario'", [{ languages: ["en"] }]);
  await open(page, app, "/cards?view=table&sort=name&page=1");
  const summary = page.getByRole("status").filter({ hasText: /cop(y|ies), / });
  await expect(summary).toHaveText("19 copies, 10 different cards");
  const other = page.getByRole("button", { name: /^Blue Italian/ });
  await expect(other).toBeVisible();
  await page.route(/cards\.savedFilters/, async (route) => { await new Promise((done) => setTimeout(done, 800)); await route.continue(); }); // Enter does not open something else before
  await other.press("Enter"); // its address is written a moment later, or with the next press
  await page.keyboard.press("Control+k");
  await field(page).fill("only eng");
  await page.keyboard.press("Enter");
  await expect(summary).toHaveText("11 copies, 7 different cards");
  await expect(page).toHaveURL("/cards?lang=en&sort=name&view=table");
  await page.waitForTimeout(1500); // the time after which the list writes its address by itself
  await expect(page).toHaveURL("/cards?lang=en&sort=name&view=table");
  await expect(page.getByRole("button", { name: /^Only English/ })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(other).toHaveAttribute("aria-pressed", "true");
});

test("a saved filter whose collection was deleted opens without it, and says so", async ({ page, app }) => {
  await app.sql("INSERT INTO portfolio.saved_filter (user_id, name, criteria) SELECT user_id, 'Gone and English', $1 FROM portfolio.app_user WHERE username = 'mario'", [{ collections: ["999999"], languages: ["en"] }]);
  await open(page, app);
  await page.keyboard.press("Control+k");
  await results(page, "Saved filters").filter({ hasText: "Gone and English" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "A collection of these filters was deleted. The list opens without it." })).toBeVisible();
  await expect(page).toHaveURL("/cards?lang=en");
});

// ---------- the actions ----------

test("it hides the values, changes the theme and changes the language, also with words of the other language", async ({ page, app }) => {
  await open(page, app);
  const run = async (words: string, name: string) => {
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox").fill(words);
    await page.getByRole("option", { name }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  };
  await run("nascondi", "Hide the values");
  await expect(page.getByRole("button", { name: "Show the values" })).toBeVisible();
  await run("scuro", "Switch to the dark theme");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await run("italiano", "Change language to Italian");
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await expect(title(page, "La tua collezione")).toBeVisible();
  await run("light", "Passa al tema chiaro");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
});

// ---------- the last things opened ----------

test("the last things opened are there after a reload, as they are now, and each person has their own", async ({ page, app }) => {
  await open(page, app);
  for (const [words, name] of [["lob-005", "Dark Magician"], ["blue lands", "Blue lands"], ["blue list", "Blue list"], ["history", "History"]] as const) {
    await page.keyboard.press("Control+k");
    await field(page).fill(words);
    await expect(panel(page).getByRole("status")).toHaveText(/result/);
    await page.keyboard.press("Enter");
    await expect(title(page, name)).toBeVisible();
  }
  const before = results(page, "Opened recently");
  await page.keyboard.press("Control+k");
  await expect(before).toHaveText([/^History/, /^Blue list/, /^Blue lands/, /^Dark Magician/]);
  await expect(marked(page)).toHaveText("History");

  await app.sql("DELETE FROM portfolio.collection_item WHERE collection_id = (SELECT collection_id FROM portfolio.collection WHERE name = 'Blue lands')");
  await app.sql("DELETE FROM portfolio.binder_pocket WHERE collection_id = (SELECT collection_id FROM portfolio.collection WHERE name = 'Blue lands')");
  await app.sql("DELETE FROM portfolio.collection WHERE name = 'Blue lands'");
  await app.sql("UPDATE portfolio.custom_set SET name = 'Blue dreams' WHERE name = 'Blue list'");
  await goTo(page, "/cards");
  await page.keyboard.press("Control+k");
  await expect(before).toHaveText([/^History/, /^Blue dreams/, /^Dark Magician/]);

  await signedIn(page.context(), app, "anna");
  await goTo(page, "/");
  await page.keyboard.press("Control+k");
  await expect(results(page, "Pages").first()).toBeVisible();
  await expect(before).toHaveCount(0);
});

// ---------- a phone ----------

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 720 }, hasTouch: true, isMobile: true });

  test("it opens from its button without the keyboard of the phone, and a tap opens a result", async ({ page, app }) => {
    await open(page, app);
    await page.getByRole("button", { name: "Search everything" }).tap();
    await expect(panel(page)).toBeFocused();
    await accessible(page);
    await panel(page).getByRole("button", { name: "Close" }).tap();
    await expect(panel(page)).toBeHidden();
    await page.getByRole("button", { name: "Search everything" }).tap();
    await field(page).tap();
    await field(page).fill("magician");
    await expect(marked(page)).toContainText("Dark Magician");
    const box = (await panel(page).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    await accessible(page);
    await marked(page).tap();
    await expect(title(page, "Dark Magician")).toBeVisible();
  });
});
