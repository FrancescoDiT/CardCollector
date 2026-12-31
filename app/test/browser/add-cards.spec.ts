import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

type Added = { code: string; copies: number; day: string };
/** What mario has registered since the last movement of the test database, the oldest first. */
async function registered(app: App): Promise<Added[]> {
  const rows = await app.sql<Added>(
    `SELECT p.collector_number AS code, m.delta AS copies, m.occurred_on::text AS day
       FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
      WHERE m.movement_id > $1 AND h.user_id = (SELECT user_id FROM portfolio.app_user WHERE username = 'mario') ORDER BY m.movement_id`, [last.get(app)]);
  return rows;
}
const last = new WeakMap<App, string>();
const codes = async (app: App) => (await registered(app)).map(({ code }) => code).sort();
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });

async function open(page: Page, app: App, address = "/cards/add") {
  last.set(app, (await app.sql<{ id: string }>("SELECT max(movement_id)::text AS id FROM portfolio.movement"))[0]!.id);
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
}
const search = (page: Page) => page.getByRole("combobox", { name: "Card name or code" });
const quick = (page: Page) => page.getByRole("textbox", { name: "Card line" });
const waiting = (page: Page) => page.getByRole("list", { name: "Lines still to add" }).getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Leave out/ }) });
const list = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Added now" }) });
const rows = (page: Page) => list(page).getByRole("listitem");
const message = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text });
const date = (page: Page) => page.getByLabel("Another day");
/** Chooses the first card of a search, and waits for its form. */
async function choose(page: Page, words: string) {
  await search(page).fill(words);
  await search(page).press("Enter");
  await expect(page.getByRole("button", { name: /^Add \d+ cop/ })).toBeEnabled();
}

test("three cards are found and added without the mouse, and the message takes the last one back", async ({ page, app }) => {
  await open(page, app);
  await expect(search(page)).toBeFocused();
  for (const [name, copies] of [["celtic guardian", "2"], ["hitotsu", "1"], ["clefairy", "3"]] as const) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Copies", { exact: true })).toBeFocused();
    await expect(page.getByRole("button", { name: "Add 1 copy" })).toBeEnabled();
    await page.keyboard.type(copies);
    await page.keyboard.press("Enter");
    await expect(search(page)).toBeFocused();
  }
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Clefairy");
  await expect(list(page)).toContainText("6 copies");
  await message(page, "Added 3 × Clefairy").getByRole("button", { name: "Undo" }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Hitotsu-Me Giant");
  await rows(page).first().getByRole("button", { name: "Undo 1 × Hitotsu-Me Giant" }).click();
  await expect(rows(page)).toHaveCount(1);
  expect((await registered(app)).map(({ code, copies }) => [code, copies])).toEqual([["LOB-E005", 2]]);
});

test("the arrows choose another card, Escape leaves the question", async ({ page, app }) => {
  await open(page, app);
  await search(page).fill("charizard");
  await expect(page.getByRole("option").nth(1)).toBeVisible();
  const second = await page.getByRole("option").nth(1).textContent();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const title = page.getByRole("heading", { level: 3 });
  await expect(title).toBeVisible();
  expect(second).toContain(await title.textContent());
  await page.getByRole("button", { name: "Choose another card" }).click();
  await expect(search(page)).toBeFocused();
});

test("ten cards are registered from the keyboard, one line after the other", async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press("Tab");
  await expect(quick(page)).toBeFocused();
  const lines = ["LOB-001", "LOB-005 x3 it nm", "LOB-010", "BS 5", "BS 14", "BS 44", "BS 88 x2", "MEW 006", "MEW 199 en 14/02/2025", "FIN 115 foil"];
  for (const line of lines) {
    await page.keyboard.type(line);
    await page.keyboard.press("Enter");
    await expect(quick(page)).toHaveValue("");
  }
  await expect(rows(page)).toHaveCount(10);
  await expect(page.getByRole("list", { name: "Lines still to add" })).toBeHidden();
  const all = await registered(app);
  expect(all).toHaveLength(10);
  expect(all.find(({ code }) => code === "LOB-005")).toMatchObject({ copies: 3, day: daysAgo(0) });
  expect(all.find(({ code }) => code === "199")).toMatchObject({ copies: 1, day: "2025-02-14" });
});

test("with slow answers nobody waits: each good line is saved once, and the others stay with their question", async ({ page, app }) => {
  await open(page, app);
  await quick(page).focus();
  await page.route(/.*/, async (route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.continue();
  });
  for (const line of ["LOB-010", "MEW 173", "BLCR-EN101", "ZZZ-001"]) {
    await page.keyboard.type(line);
    await page.keyboard.press("Enter");
  }
  await expect(quick(page)).toHaveValue("");
  await expect(rows(page)).toHaveCount(2, { timeout: 15_000 });
  await expect(waiting(page)).toHaveCount(2);
  await expect(waiting(page).nth(0)).toContainText("This code has 2 rarities.");
  await expect(waiting(page).nth(1)).toContainText("There is no set with code ZZZ.");
  expect(await codes(app)).toEqual(["173", "LOB-010"]);
  await page.unrouteAll({ behavior: "wait" });

  await waiting(page).nth(0).getByRole("button", { name: /^Secret Rare/ }).click();
  await expect(rows(page)).toHaveCount(3);
  await waiting(page).getByRole("button", { name: "Correct ZZZ-001" }).click();
  await expect(quick(page)).toHaveValue("ZZZ-001");
  await expect(quick(page)).toBeFocused();
  await expect(waiting(page)).toHaveCount(0);
  expect(await codes(app)).toEqual(["173", "BLCR-EN101", "LOB-010"]);
});

test("a line that is corrected and sent at once adds the new card, not the one that was seen", async ({ page, app }) => {
  await open(page, app);
  await quick(page).fill("LOB-005");
  await expect(page.getByText("Dark Magician", { exact: true }).last()).toBeVisible();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("10");
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(1);
  expect(await codes(app)).toEqual(["LOB-010"]);
});

test("the connection is cut after a save: the line stays, and its button saves nothing twice", async ({ page, app }) => {
  await open(page, app);
  app.line.cut("before");
  await quick(page).fill("LOB-010 x2");
  await quick(page).press("Enter");
  const line = page.getByRole("list", { name: "Lines still to add" }).getByRole("listitem");
  await expect(line.getByRole("alert")).toContainText("There is no connection with the server.");
  await expect(line.getByRole("button", { name: /^Correct/ })).toBeHidden(); // written again it would be another change
  expect(await codes(app)).toEqual(["LOB-010"]);
  app.line.mend();
  await line.getByRole("button", { name: "Try again" }).click();
  await expect(line).toBeHidden();
  await expect(rows(page)).toHaveCount(1);
  expect(await registered(app)).toHaveLength(1);
});

test("the same with the form: it keeps what was typed, and the second press saves nothing twice", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "hitotsu");
  await page.getByLabel("Note").fill("from the old box");
  app.line.cut("before");
  await page.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "There is no connection" })).toBeVisible();
  await expect(page.getByLabel("Note")).toHaveValue("from the old box");
  app.line.mend();
  await page.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(rows(page)).toHaveCount(1);
  expect(await registered(app)).toHaveLength(1);
});

test("a day after today or before 1993 is refused, one before the release only warns, and the copy is in the history on its day", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "hitotsu");
  const send = page.getByRole("button", { name: "Add 1 copy" });
  for (const [day, why] of [[daysAgo(-1), "The date cannot be after today"], ["1025-02-14", "Check the year"]] as const) {
    await date(page).fill(day);
    await date(page).blur();
    await expect(page.getByRole("alert").filter({ hasText: why })).toBeVisible();
    await expect(send).toBeDisabled();
  }
  await date(page).fill("2001-05-01");
  await expect(page.getByText("came out on 8 March 2002, after the date you chose")).toBeVisible();
  await expect(send).toBeEnabled();
  await date(page).fill("2005-05-01");
  await expect(page.getByText("came out on")).toBeHidden();
  await send.click();
  await expect(rows(page)).toContainText("Dated 1 May 2005");
  await page.goto("/history?search=hitotsu");
  await expect(page.getByRole("region", { name: "1 May 2005" })).toContainText("Hitotsu-Me Giant");
});

test("the price of a past day is offered and not written, and before the first saved one it is not known", async ({ page, app }) => {
  await app.sql("INSERT INTO ingest.sync_run (job, source_id, status, source_version, finished_at) SELECT 'prices', source_id, 'ok', $1, now() FROM ingest.source WHERE code = 'cardmarket'", [daysAgo(90)]);
  await open(page, app);
  await choose(page, "LOB-005");
  await page.getByRole("radio", { name: "A week ago" }).click();
  const offer = page.getByRole("button", { name: /^Use .* the price of that day$/ });
  await expect(offer).toBeVisible();
  const paid = page.getByLabel("Price paid for each");
  await expect(paid).toHaveValue("");
  await offer.click();
  await expect(paid).toHaveValue(/^\d+\.\d\d$/);
  await expect(page.getByText(/^They count in the value chart from that day/)).toBeVisible();
  await date(page).fill(daysAgo(200));
  await expect(page.getByText("Not known")).toBeVisible();
  await expect(page.getByText(/^Prices are only saved from /)).toBeVisible();
  await expect(offer).toBeHidden();
});

test("after a past day the page says that the chart follows, until it has", async ({ page, app }) => {
  await page.clock.install();
  await open(page, app);
  const follows = page.getByText("The value chart follows in a few minutes.");
  await quick(page).fill("LOB-010");
  await quick(page).press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await expect(follows).toBeHidden();
  await quick(page).fill(`LOB-010 ${daysAgo(10)}`);
  await quick(page).press("Enter");
  await expect(rows(page)).toHaveCount(2);
  await expect(follows).toBeVisible();
  await app.sql("UPDATE portfolio.app_user SET value_due_from = current_date + 1 WHERE username = 'mario'"); // what the daily program does at its next pass
  await page.clock.fastForward(61_000);
  await expect(follows).toBeHidden();
});

test("a page that stays open over the night knows the new day", async ({ page, app }) => {
  await page.clock.install();
  await open(page, app, "/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  // The time zone where the day of tomorrow is the day of now.
  const [zone] = await app.sql<{ hours: number }>("SELECT 24 + extract(hour FROM (now() AT TIME ZONE 'Europe/Rome') - (now() AT TIME ZONE 'UTC'))::int AS hours");
  const [base] = await app.sql<{ name: string }>("SELECT current_database() AS name");
  await app.sql(`ALTER DATABASE ${base!.name} SET timezone = '<next>-${zone!.hours}'`);
  await app.sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()");
  await page.clock.fastForward("24:00:00");
  await page.getByRole("link", { name: "Add cards" }).click();
  await expect(date(page)).toHaveValue(daysAgo(-1));
  await expect(page.getByRole("radio", { name: "Today" })).toBeChecked();
  await quick(page).fill("LOB-010");
  await quick(page).press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("radio", { name: "Yesterday" }).click();
  await quick(page).fill("BS 5");
  await quick(page).press("Enter");
  await expect(rows(page)).toHaveCount(2);
  expect((await registered(app)).map(({ day }) => day)).toEqual([daysAgo(-1), daysAgo(0)]);
});

test("the list goes on when its first addition is too old to be known", async ({ page, app }) => {
  await open(page, app);
  await quick(page).fill("LOB-010");
  await quick(page).press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await app.sql("DELETE FROM portfolio.change"); // the daily program does it after two days
  await quick(page).fill("BS 5");
  await quick(page).press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Clefairy");
  await app.sql("DELETE FROM portfolio.change");
  await page.getByRole("link", { name: "Overview" }).first().click();
  await expect(page.getByRole("heading", { name: "Your collection" })).toBeVisible();
  await page.getByRole("link", { name: "Add cards" }).click();
  await expect(list(page)).toContainText("The cards you add show up here.");
});

test("how the cards arrived, the day and the collection stay for the next card, the rest starts again", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "MEW 173");
  await page.getByRole("radio", { name: "Yesterday" }).click();
  await page.getByRole("radiogroup", { name: "How you got them" }).first().getByRole("radio", { name: "Gift" }).click();
  await page.getByLabel("Collection").click();
  await page.getByRole("option", { name: "Blue 151" }).click();
  await page.getByLabel("Condition").click();
  await page.getByRole("option", { name: "PO" }).click();
  await page.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(rows(page)).toContainText("Blue 151");
  await choose(page, "MEW 205");
  await expect(page.getByRole("radio", { name: "Yesterday" })).toBeChecked();
  await expect(page.getByRole("radiogroup", { name: "How you got them" }).first().getByRole("radio", { name: "Gift" })).toBeChecked();
  await expect(page.getByLabel("Collection")).toContainText("Blue 151");
  await expect(page.getByLabel("Condition")).toContainText("EX");
  await rows(page).getByRole("button", { name: /^Undo/ }).click();
  await expect(rows(page)).toHaveCount(0);
  const [inside] = await app.sql<{ n: number }>("SELECT count(*)::int AS n FROM portfolio.collection_item i JOIN portfolio.collection c USING (collection_id) WHERE c.name = 'Blue 151'");
  expect(inside!.n).toBe(2); // the ones of before
});

test("an address can choose the card, and one that does not exist leaves the search", async ({ page, app }) => {
  const [card] = await app.sql<{ id: string }>("SELECT printing_id::text AS id FROM catalog.printing WHERE collector_number = 'LOB-010'");
  await open(page, app, `/cards/add?card=${card!.id}`);
  await expect(page.getByRole("heading", { name: "Hitotsu-Me Giant" })).toBeVisible();
  for (const wrong of ["999999999", "nothing"]) {
    await page.goto(`/cards/add?card=${wrong}`);
    await expect(page.getByRole("alert").filter({ hasText: "This card is not in the catalogue." })).toBeVisible();
    await expect(search(page)).toBeVisible();
  }
});

test("a wish fills the form for its one copy, and afterwards it is no longer there", async ({ page, app }) => {
  const [wish] = await app.sql<{ id: string }>("SELECT wishlist_item_id::text AS id FROM portfolio.wishlist_item JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' AND paid_price = 350");
  await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || '{\"hideValues\": true}' WHERE username = 'mario'");
  await open(page, app, `/cards/add?wish=${wish!.id}`);
  await expect(page.getByRole("heading", { name: "Charizard" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Holo · Unlimited/ })).toBeChecked();
  await expect(page.getByText("350")).toHaveCount(0);
  await page.getByRole("button", { name: "Show the values" }).last().click();
  await expect(page.getByLabel("Price paid")).toHaveValue("350.00");
  await expect(page.getByLabel("Collection")).toContainText("Blue favourites");
  await expect(page.getByLabel("Note")).toHaveValue("For mario");
  await expect(page.getByLabel("Copies", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(message(page, "Added 1 × Charizard. This wish is no longer on the list")).toBeVisible();
  await expect(page).not.toHaveURL(/cards\/add/);
  expect(await registered(app)).toMatchObject([{ code: "4", copies: 1 }]);
  await page.goto(`/cards/add?wish=${wish!.id}`);
  await expect(page.getByRole("heading", { name: "This wish is no longer on the list" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Add cards" }).click();
  await expect(search(page)).toBeVisible();
});
