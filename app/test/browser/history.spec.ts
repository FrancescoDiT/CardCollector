import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

async function open(page: Page, app: App, address = "/history") {
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
  await expect(page.getByRole("heading", { name: "History", level: 1 })).toBeVisible();
}
const summary = (page: Page) => page.getByRole("status").filter({ hasText: /movements?, / });
const cancels = (page: Page) => page.getByRole("button", { name: /^Cancel this movement/ });
const days = (page: Page) => page.getByRole("heading", { level: 2 });

/** One movement of one copy, `rows` times on each of these days ago. */
const addMany = (app: App, some: Record<number, number>) =>
  app.sql(
    `INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on)
     SELECT (SELECT max(holding_id) FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = 'mario'), 1, 'pack', current_date - days.key::int
       FROM jsonb_each_text($1::jsonb) days, generate_series(1, days.value::int)`, [JSON.stringify(some)]);

test("a cancelled movement leaves every count, and its message brings it back", async ({ page, app }) => {
  await open(page, app);
  await expect(summary(page)).toHaveText("15 movements, 21 copies in and 2 out");
  await page.getByRole("button", { name: "Cancel this movement: +1 The Forgotten Challenger" }).click();
  await expect(summary(page)).toHaveText("14 movements, 20 copies in and 2 out");
  await expect(page.getByRole("link", { name: "The Forgotten Challenger" })).toBeHidden();
  await page.getByRole("listitem").filter({ hasText: "Movement cancelled: +1 The Forgotten Challenger" }).getByRole("button", { name: "Undo" }).click();
  await expect(summary(page)).toHaveText("15 movements, 21 copies in and 2 out");
  await expect(page.getByRole("link", { name: "The Forgotten Challenger" })).toBeVisible();
});

test("a movement whose copies are in a collection, or went away later, stays and says why", async ({ page, app }) => {
  await open(page, app);
  const row = (name: string) => page.getByRole("listitem").filter({ has: page.getByRole("button", { name }) });
  await page.getByRole("button", { name: "Cancel this movement: +1 Ampharos" }).click();
  await expect(row("Cancel this movement: +1 Ampharos").getByRole("alert")).toContainText('1 of these copies is in "Blue favourites" now. Take it out first.');
  await page.getByRole("button", { name: "Cancel this movement: +1 Blinding Beam" }).click();
  await expect(row("Cancel this movement: +1 Blinding Beam").getByRole("alert")).toContainText("Some of these copies went away on");
  await expect(summary(page)).toHaveText("15 movements, 21 copies in and 2 out");
});

test("a file is one line that opens its rows, and is cancelled as a whole", async ({ page, app }) => {
  await open(page, app);
  const file = page.getByRole("button", { name: /^Import of blue\.csv/ });
  await expect(page.getByRole("link", { name: "Pikachu" })).toHaveCount(1);
  await file.click();
  await expect(file).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: "Pikachu" })).toHaveCount(2);
  await page.getByRole("button", { name: "Cancel the import" }).click();
  await expect(file).toBeHidden();
  await expect(summary(page)).toHaveText("14 movements, 20 copies in and 2 out");
  await page.getByRole("listitem").filter({ hasText: "Import cancelled: 1 copy" }).getByRole("button", { name: "Undo" }).click();
  await expect(file).toBeVisible();
});

test("the filters are in the address, and a reload finds them", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("combobox", { name: "Kind of movement" }).click();
  await page.getByRole("option", { name: "Sale" }).click();
  await expect(summary(page)).toHaveText("1 movement, 0 copies in and 1 out");
  await page.getByRole("searchbox").fill("magician");
  await expect(page).toHaveURL("/history?search=magician&kind=sale");
  await page.reload();
  await expect(page.getByRole("searchbox")).toHaveValue("magician");
  await expect(summary(page)).toHaveText("1 movement, 0 copies in and 1 out");
  await page.getByRole("radio", { name: "7 days" }).click();
  await expect(page.getByRole("heading", { name: "No movement with these filters" }).or(page.getByText("No movement with these filters"))).toBeVisible();
  await page.getByRole("button", { name: "Remove the filters" }).click();
  await expect(summary(page)).toHaveText("15 movements, 21 copies in and 2 out");
});

test("a long history opens in pages: a day that goes on has one heading, and a reload finds the place", async ({ page, app }) => {
  await addMany(app, { 3: 50, 4: 40, 6: 60 });
  await open(page, app);
  await expect(cancels(page)).toHaveCount(60);
  await page.getByRole("button", { name: "Show 60 more" }).click();
  await expect(cancels(page)).toHaveCount(120);
  expect(await days(page).allTextContents()).toHaveLength(4); // today, and the three days above
  await page.getByRole("button", { name: "Show 45 more" }).click();
  await expect(cancels(page)).toHaveCount(164); // and the file
  await expect(page.getByRole("button", { name: /^Show \d+ more/ })).toBeHidden();
  await cancels(page).last().scrollIntoViewIfNeeded();
  await expect(page).toHaveURL("/history?page=3");
  const place = await page.evaluate(() => scrollY);
  await page.reload();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(place - 900);
  await expect(cancels(page).last()).toBeAttached();

  // The second page is far, so nobody has asked for it yet. The last one is asked again after a change.
  await expect(cancels(page)).toHaveCount(104);
  await cancels(page).last().click();
  await expect(summary(page)).toContainText("164 movements");
  await expect(cancels(page)).toHaveCount(103);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 2));
  await expect(cancels(page)).toHaveCount(163);
});

test("who has never added anything finds the way to the first card", async ({ page, context, app }) => {
  await app.sql("INSERT INTO portfolio.app_user (username) VALUES ('empty')");
  await app.sql("INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT sha256('empty'::bytea), user_id, now() + interval '1 day' FROM portfolio.app_user WHERE username = 'empty'");
  await context.addCookies([{ name: "cardcollector-session", value: "empty", url: app.url }]);
  await page.goto("/history");
  await expect(page.getByText("No movement yet")).toBeVisible();
  await expect(page.getByRole("searchbox")).toBeHidden();
  await page.getByRole("main").getByRole("link", { name: "Add cards" }).click();
  await expect(page.getByRole("combobox", { name: "Card name or code" })).toBeFocused();
});
