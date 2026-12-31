import type { Page } from "@playwright/test";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

type Row = { wish: string; lang: string | null; condition: string | null; variant: string | null; limit: string | null; currency: string | null; kind: string | null; paid: string | null; note: string | null; triggered: string | null };
/** The wishes of mario for a card, the oldest first. */
const saved = (app: App, code: string) =>
  app.sql<Row>(
    `SELECT wishlist_item_id::text AS wish, lang_code AS lang, condition_code AS condition, variant_id::text AS variant, max_price::text AS "limit", w.currency, kind, paid_price::text AS paid, note, triggered_on::text AS triggered
       FROM portfolio.wishlist_item w JOIN catalog.printing USING (printing_id) JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' AND collector_number = $1 ORDER BY wishlist_item_id`, [code]);
/** `below 10.80 EUR on`, one for each alert of mario on a card. */
const alerts = async (app: App, code: string) =>
  (await app.sql<{ alert: string }>(
    `SELECT concat_ws(' ', direction, threshold, a.currency, CASE WHEN is_active THEN 'on' ELSE 'off' END) AS alert
       FROM portfolio.price_alert a JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing USING (printing_id) JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' AND collector_number = $1 ORDER BY 1`, [code])).map(({ alert }) => alert);
const currency = (app: App, of: "EUR" | "USD") => app.sql("UPDATE portfolio.app_user SET currency = $1 WHERE username = 'mario'", [of]);

async function open(page: Page, app: App, address = "/wishlist") {
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}
const wish = (page: Page, name: string | RegExp) => page.getByRole("article", { name });
const row = (page: Page, name: string) => page.getByRole("main").getByRole("listitem").filter({ hasText: name });
const dialog = (page: Page) => page.getByRole("dialog");
const message = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });
async function pick(page: Page, label: string, value: string | RegExp) {
  await dialog(page).getByLabel(label, { exact: true }).click();
  await page.getByRole("option", { name: value }).click();
}
async function choose(page: Page, words: string) {
  const search = page.getByRole("combobox", { name: "Card name or code" });
  await search.fill(words);
  await search.press("Enter");
}

test("two copies are added with their data, and each one keeps its own", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("button", { name: "New wish" }).click();
  await expect(page.getByRole("combobox", { name: "Card name or code" })).toBeFocused();
  await choose(page, "celtic guardian");
  await expect(dialog(page).getByLabel("Copies", { exact: true })).toBeFocused();
  await page.keyboard.type("2");
  await pick(page, "Version", /^1st Edition/);
  await pick(page, "Language", "Italian");
  await pick(page, "Condition", /^EX/);
  await dialog(page).getByLabel("Most you would pay").fill("7,5");
  await pick(page, "How it comes", "Purchase");
  await dialog(page).getByLabel("Price paid or agreed").fill("6");
  await dialog(page).getByLabel("Note").fill("At the fair");
  await accessible(page);
  await dialog(page).getByRole("button", { name: "Add 2 wishes" }).click();
  await expect(dialog(page)).toContainText("Added. You can choose another card, or close.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "New wish" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Wishes 5" })).toBeVisible();

  await wish(page, /Celtic Guardian, copy 2 of 2/).getByRole("button", { name: /^Edit the wish/ }).click();
  await pick(page, "Language", "English");
  await dialog(page).getByLabel("Most you would pay").fill("");
  await pick(page, "How it comes", "Trade");
  await expect(dialog(page).getByLabel("Price paid or agreed")).toBeHidden();
  await dialog(page).getByLabel("Note").fill("");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();

  await page.reload();
  await expect(wish(page, /Celtic Guardian, copy 1 of 2/)).toContainText(/1st Edition\s*IT\s*EX.*€12\.00.*€7\.50.*Purchase.*€6\.00.*60% above the limit.*At the fair/is);
  await expect(wish(page, /Celtic Guardian, copy 2 of 2/)).toContainText(/1st Edition\s*EN\s*EX.*€12\.00.*None.*Trade.*Any price/is);
  const same = { condition: "EX", variant: "40007" };
  expect(await saved(app, "LOB-E005")).toMatchObject([
    { ...same, lang: "it", limit: "7.50", currency: "EUR", kind: "purchase", paid: "6.00", note: "At the fair" },
    { ...same, lang: "en", limit: null, currency: null, kind: "trade", paid: null, note: null },
  ]);
});

test("a wish that moves to another card keeps the version, when that card has it", async ({ page, app }) => {
  await open(page, app);
  await wish(page, "Charizard").getByRole("button", { name: /^Edit the wish/ }).click();
  await dialog(page).getByRole("button", { name: "Change card" }).click();
  await choose(page, "clefairy");
  await expect(dialog(page).getByLabel("Version", { exact: true })).toContainText("Holo · Unlimited");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(wish(page, "Clefairy")).toContainText("€25.00");
  expect(await saved(app, "5")).toMatchObject([{ variant: "40050", limit: "100.00", paid: "350.00", note: "For mario" }]);
});

test("a limit in dollars stays in dollars, and a new note does not take its notice away", async ({ page, app }) => {
  await currency(app, "USD");
  await open(page, app);
  await wish(page, "Charizard").getByRole("button", { name: /^Change the most/ }).click();
  await page.keyboard.press("Delete"); // written over, an amount stays in euros
  await page.keyboard.type("22");
  await page.keyboard.press("Enter");
  await expect(wish(page, "Charizard")).toContainText("$22.00");
  await expect.poll(async () => (await saved(app, "4"))[0]).toMatchObject({ limit: "22.00", currency: "USD" }); // the page shows it before the answer
  await app.sql("UPDATE portfolio.wishlist_item SET triggered_on = current_date, triggered_price = 20 WHERE max_price = 22");
  await currency(app, "EUR");
  await page.reload();
  await expect(wish(page, "Charizard")).toContainText("€20.00"); // the rate of the test database is 1.10
  await wish(page, "Charizard").getByRole("button", { name: /^Edit the wish/ }).click();
  await expect(dialog(page).getByLabel("Most you would pay")).toHaveValue("22.00");
  await dialog(page).getByLabel("Note").fill("Ask again");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(wish(page, "Charizard")).toContainText("Ask again");
  const [now] = await saved(app, "4");
  expect(now).toMatchObject({ limit: "22.00", currency: "USD", note: "Ask again" });
  expect(now!.triggered).not.toBeNull();
});

test("a wish for any version has the price of the cheapest one, and opens the card on it", async ({ page, app }) => {
  await open(page, app);
  await expect(wish(page, /^Mew/)).toContainText(/Today from€4\.00/);
  await wish(page, /^Mew/).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/cards\/30046\?variant=40064$/);
  await expect(page.getByRole("main").getByRole("radio", { checked: true }).filter({ hasText: "€" })).toContainText("€4.00");
});

test("the second click of a double click that saves a wish does nothing to the page behind", async ({ page, app }) => {
  await open(page, app);
  await wish(page, "Charizard").getByRole("button", { name: /^Edit the wish/ }).click();
  await dialog(page).getByLabel("Note").fill("Once");
  for (const late of ["Version", "Collection"]) await expect(dialog(page).getByLabel(late, { exact: true })).toBeVisible(); // the window grows with them
  const button = dialog(page).getByRole("button", { name: "Save" });
  await button.scrollIntoViewIfNeeded();
  const save = (await button.boundingBox())!;
  const [x, y] = [save.x + save.width / 2, save.y + save.height / 2];
  await page.mouse.click(x, y);
  await expect(dialog(page)).toBeHidden();
  await expect(wish(page, "Charizard")).toContainText("Once");
  // What is behind now has a button exactly there, and the browser counts this click as the second one.
  await page.evaluate(([left, top]) => {
    const behind = document.querySelector<HTMLElement>("article button[title^=Remove]")!;
    Object.assign(behind.style, { position: "fixed", left: `${left! - 20}px`, top: `${top! - 20}px`, width: "40px", height: "40px", zIndex: "99" });
    if (document.elementFromPoint(left!, top!)?.closest("button") !== behind) throw new Error("something else is there");
  }, [x, y]);
  const sent: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST") sent.push(request.url()); });
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await page.reload();
  await expect(page.getByRole("tab", { name: "Wishes 3" })).toBeVisible();
  expect(sent).toEqual([]);
});

test("a press on a message leaves the keyboard where it is", async ({ page, app }) => {
  await open(page, app);
  await wish(page, "Charizard").getByRole("button", { name: /^Remove/ }).click();
  await expect(wish(page, "Charizard")).toBeHidden();
  await wish(page, "Lightning Bolt").getByRole("button", { name: /^Change the most/ }).click();
  await page.keyboard.type("1");
  await message(page, "removed").getByRole("button", { name: "Undo" }).click();
  await page.keyboard.type("2");
  await expect(page.getByLabel("Most you would pay for Lightning Bolt")).toHaveValue("12");
  await expect(wish(page, "Charizard")).toBeVisible();
  await page.keyboard.type("3");
  await expect(page.getByLabel("Most you would pay for Lightning Bolt")).toHaveValue("123");
});

test("the limit is changed in its place: Enter saves, Escape goes back, zero is refused, an empty field takes it away", async ({ page, app }) => {
  await open(page, app);
  const change = wish(page, "Charizard").getByRole("button", { name: /^Change the most/ });
  const field = page.getByLabel("Most you would pay for Charizard");
  await change.click();
  await expect(field).toBeFocused();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "above zero" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(change).toBeFocused();
  await expect(change).toContainText("€100.00");
  await page.keyboard.press("Enter");
  await expect(field).toBeFocused();
  await page.keyboard.type("450");
  await page.keyboard.press("Enter");
  await expect(change).toBeFocused();
  await expect(wish(page, "Charizard")).toContainText("Within your limit");
  await change.click();
  await field.fill("");
  await page.getByRole("heading", { level: 1 }).click(); // leaving the field saves too
  await expect(wish(page, "Charizard")).toContainText("Any price");
  expect(await saved(app, "4")).toMatchObject([{ limit: null, currency: null }]);
});

test("a removed wish comes back with everything it had, and one more copy has the same data", async ({ page, app }) => {
  await open(page, app);
  const [before] = await saved(app, "4");
  await wish(page, "Charizard").getByRole("button", { name: "Remove Charizard from the wishlist" }).click();
  await expect(wish(page, "Charizard")).toBeHidden();
  await expect(page.getByRole("tab", { name: "Wishes 2" })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true); // the keyboard goes on from the list
  await message(page, "1 wish for Charizard removed").getByRole("button", { name: "Undo" }).click();
  await expect(wish(page, "Charizard")).toBeVisible();
  expect(await saved(app, "4")).toEqual([before]);
  await wish(page, "Charizard").getByRole("button", { name: /^One more copy/ }).click();
  await expect(wish(page, /Charizard, copy \d of 2/)).toHaveCount(2);
  const two = await saved(app, "4");
  expect(two.map((row) => ({ ...row, wish: before!.wish }))).toEqual([before, before]);
});

test("\"I got it\" opens the form already filled, and goes back to the list, also after a reload", async ({ page, app }) => {
  await open(page, app, "/wishlist?sort=name");
  const got = wish(page, "Charizard").getByRole("link", { name: "I got it: add Charizard" });
  await got.click();
  await expect(page.getByLabel("Note")).toHaveValue("For mario");
  await page.goBack();
  await expect(got).toBeVisible();
  await got.click();
  await expect(page.getByLabel("Note")).toHaveValue("For mario");
  await page.reload();
  await page.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(page).toHaveURL(/\/wishlist\?sort=name$/);
  await expect(page.getByRole("tab", { name: "Wishes 2" })).toBeVisible();
  await expect(wish(page, "Charizard")).toBeHidden();
  expect(await saved(app, "4")).toEqual([]);
});

test("an alert is made 10% below today, changed, switched off, deleted and taken back", async ({ page, app }) => {
  await open(page, app, "/wishlist?tab=alerts");
  await page.getByRole("button", { name: "New alert" }).click();
  await choose(page, "celtic guardian");
  await pick(page, "Version", "1st Edition");
  await expect(dialog(page)).toContainText("€12.00");
  await dialog(page).getByRole("button", { name: "10% below today" }).click();
  await expect(dialog(page).getByLabel("Price", { exact: true })).toHaveValue("10.80");
  await accessible(page);
  await dialog(page).getByRole("button", { name: "Create the alert" }).click();
  await expect(row(page, "Celtic Guardian")).toContainText(/drops to €10\.80.*€12\.00.*Waiting.*it has to drop 10%/s);
  await expect(page.getByRole("tab", { name: "Price alerts 3" })).toBeVisible();

  await row(page, "Celtic Guardian").getByRole("button", { name: /^Edit the alert/ }).click();
  await dialog(page).getByRole("radio", { name: "Rises to" }).click();
  await dialog(page).getByLabel("Price", { exact: true }).fill("11");
  await expect(dialog(page)).toContainText("Today's price is already there");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(row(page, "Celtic Guardian")).toContainText("rises to €11.00");
  await row(page, "Celtic Guardian").getByRole("switch").click();
  await expect(row(page, "Celtic Guardian")).toContainText("Off");
  await page.reload();
  await expect(row(page, "Celtic Guardian").getByRole("switch")).not.toBeChecked();
  expect(await alerts(app, "LOB-E005")).toEqual(["above 11.00 EUR off"]);

  await row(page, "Celtic Guardian").getByRole("button", { name: /^Delete the alert/ }).click();
  await expect(row(page, "Celtic Guardian")).toBeHidden();
  await message(page, "Alert deleted").getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "Celtic Guardian")).toBeVisible();
  expect(await alerts(app, "LOB-E005")).toEqual(["above 11.00 EUR off"]);
});

test("an alert of 20 dollars stays of 20 dollars for who goes over to euros", async ({ page, app }) => {
  await currency(app, "USD");
  await open(page, app, "/wishlist?tab=alerts");
  await page.getByRole("button", { name: "New alert" }).click();
  await choose(page, "celtic guardian");
  await dialog(page).getByRole("radio", { name: "Rises to" }).click();
  await dialog(page).getByLabel("Price", { exact: true }).fill("20");
  await page.keyboard.press("Enter");
  await expect(row(page, "Celtic Guardian")).toContainText("rises to $20.00");
  await currency(app, "EUR");
  await page.reload();
  await expect(row(page, "Celtic Guardian")).toContainText("rises to €18.18");
  await row(page, "Celtic Guardian").getByRole("button", { name: /^Edit the alert/ }).click();
  await expect(dialog(page).getByLabel("Price", { exact: true })).toHaveValue("20.00");
  await dialog(page).getByRole("radio", { name: "Drops to" }).click();
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(row(page, "Celtic Guardian")).toContainText("drops to €18.18");
  expect(await alerts(app, "LOB-E005")).toEqual(["below 20.00 USD on"]);
  // A tenth less of a price in euros is in euros too.
  await row(page, "Celtic Guardian").getByRole("button", { name: /^Edit the alert/ }).click();
  await dialog(page).getByRole("button", { name: "10% below today" }).click();
  await expect(dialog(page).getByLabel("Price", { exact: true })).toHaveValue("10.80");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(row(page, "Celtic Guardian")).toContainText("drops to €10.80");
  expect(await alerts(app, "LOB-E005")).toEqual(["below 10.80 EUR on"]);
});

test("a reached alert says when and at what price, and a new price switches it on again", async ({ page, app }) => {
  await open(page, app, "/wishlist?tab=alerts");
  const reached = row(page, "Sephiroth");
  await expect(reached).toContainText(/Reached.*at €55\.00/s);
  await expect(reached.getByRole("switch")).not.toBeChecked();
  await reached.getByRole("button", { name: /^Edit the alert/ }).click();
  await dialog(page).getByLabel("Price", { exact: true }).fill("1");
  await expect(dialog(page).getByRole("switch", { name: "Alert on" })).toBeChecked();
  await accessible(page);
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(reached).toContainText("Waiting");
});

test("a version without a price can have no alert", async ({ page, app }) => {
  await open(page, app, "/wishlist?tab=alerts");
  await page.getByRole("button", { name: "New alert" }).click();
  await choose(page, "LOB-010");
  await pick(page, "Version", "1st Edition");
  await expect(dialog(page)).toContainText("This version has no Cardmarket price");
  await expect(dialog(page).getByRole("button", { name: "Create the alert" })).toBeHidden();
  await pick(page, "Version", "Unlimited");
  await expect(dialog(page).getByRole("button", { name: "Create the alert" })).toBeVisible();
});

test("with the values hidden no amount can be read or changed", async ({ page, app }) => {
  await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || '{\"hideValues\": true}' WHERE username = 'mario'");
  await open(page, app);
  await expect(wish(page, "Charizard")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("€");
  await expect(wish(page, "Charizard").getByRole("button", { name: /^Change the most/ })).toBeHidden();
  await wish(page, "Charizard").getByRole("button", { name: /^Edit the wish/ }).click();
  await expect(dialog(page).getByLabel("Most you would pay")).toBeHidden();
  await dialog(page).getByLabel("Note").fill("Still there");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(wish(page, "Charizard")).toContainText("Still there");
  expect(await saved(app, "4")).toMatchObject([{ limit: "100.00", paid: "350.00" }]); // what could not be seen has not changed
  await page.getByRole("main").getByRole("button", { name: "Show the values" }).click();
  await expect(wish(page, "Charizard")).toContainText("€100.00");
});

test("the heart of a card adds one wish for the version on the screen, also with a double click, and opens the wishes", async ({ page, app }) => {
  await open(page, app, "/cards/30004?variant=40007");
  await page.getByRole("button", { name: "Add to wishlist" }).dblclick();
  const heart = page.getByRole("button", { name: /^In your wishlist/ });
  await expect(heart).toBeVisible();
  expect(await saved(app, "LOB-E005")).toMatchObject([{ variant: "40007", limit: null }]);

  // "Edit" of the message opens the form, and closing it leaves the page as it was.
  await message(page, "Celtic Guardian is on the wishlist").getByRole("button", { name: "Edit" }).click();
  await dialog(page).getByLabel("Most you would pay").fill("5");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();
  await heart.click();
  const list = page.getByRole("dialog", { name: "Your wishes for this card" });
  await expect(list).toContainText(/1st Edition.*€5\.00/s);
  await list.getByRole("button", { name: /^One more copy/ }).click();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await accessible(page);
  await list.getByRole("link", { name: /^I got/ }).first().click();
  await expect(page).toHaveURL(/\/cards\/add\?wish=/);
  await page.goBack();
  await expect(page).toHaveURL(/variant=40007/);
  await heart.click();
  for (const left of [1, 0]) {
    await list.getByRole("button", { name: /^Remove/ }).first().click();
    if (left > 0) await expect(list.getByRole("listitem")).toHaveCount(left);
  }
  await expect(page.getByRole("button", { name: "Add to wishlist" })).toBeVisible();
  await expect(list).toBeHidden();
});

test("the bell of a card follows the version on the screen", async ({ page, app }) => {
  await open(page, app, "/cards/30002?variant=40004");
  await page.getByRole("button", { name: "Alert on" }).click();
  await expect(dialog(page).getByLabel("Price", { exact: true })).toHaveValue("400.00");
  await page.keyboard.press("Escape");
  await page.goto("/cards/30002?variant=40003");
  await page.getByRole("button", { name: "Price alert" }).click();
  await dialog(page).getByRole("button", { name: "10% below today" }).click();
  await dialog(page).getByRole("button", { name: "Create the alert" }).click();
  await expect(page.getByRole("button", { name: "Alert on" })).toBeVisible();
  expect(await alerts(app, "LOB-005")).toEqual(["above 400.00 EUR on", "below 36.00 EUR on"]);
});

test("a game without wishes says it, and shows the ones of the others", async ({ page, app }) => {
  await open(page, app, "/wishlist?game=yugioh");
  await expect(page.getByRole("heading", { name: "Wishlist" })).toBeVisible();
  await expect(page.getByRole("main").getByText("No wishes for Yu-Gi-Oh!")).toBeVisible();
  await expect(page.getByRole("button", { name: "New wish" })).toHaveCount(1);
  await page.getByRole("tab", { name: "Price alerts 1" }).click();
  await expect(page).toHaveURL(/game=yugioh.*tab=alerts/);
  await expect(row(page, "rises to €400.00")).toBeVisible();
  await page.getByRole("tab", { name: "Wishes 0" }).click();
  await page.getByRole("main").getByRole("button", { name: "Show all games" }).click();
  await expect(wish(page, "Charizard")).toBeVisible();
});
