import type { Page } from "@playwright/test";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

/** A press is heard only when the code of the page is running, a moment after the page is seen. */
async function open(page: Page, app: App, address = "/sets") {
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
  await page.waitForLoadState("networkidle");
}
const panel = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title, level: 2 }) });
const rows = (page: Page, title: string) => panel(page, title).getByRole("listitem");
const message = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const addressOf = async (app: App, slug: string) => `/sets/${(await app.sql<{ id: string }>("SELECT set_id::text AS id FROM catalog.card_set WHERE slug = $1", [slug]))[0]!.id}`;
/** The wishes of mario for the cards of a set, with the collection where each one goes. */
const wishes = (app: App, slug: string) =>
  app.sql<{ number: string; version: boolean; goes: string | null }>(
    `SELECT collector_number AS number, w.variant_id IS NOT NULL AS version, c.name AS goes
       FROM portfolio.wishlist_item w JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id) JOIN portfolio.app_user u ON u.user_id = w.user_id
       LEFT JOIN portfolio.collection c USING (collection_id) WHERE username = 'mario' AND s.slug = $1 ORDER BY 1`, [slug]);

test("a month with more sets than a page has one heading, and its line goes on", async ({ page, app }) => {
  // 150 sets in three months, so every page of 60 ends in the middle of one
  await app.sql(`
    WITH s AS (
      INSERT INTO catalog.card_set (game_id, slug, code, name, released_on, card_count) SELECT 3, 'many-' || n, 'm' || n, 'Many ' || n, date_trunc('month', current_date - interval '13 months')::date - (n % 3) * 30 - 5, 10
        FROM generate_series(1, 150) n RETURNING set_id
    ), c AS (INSERT INTO catalog.card (game_id, name) VALUES (3, 'One of many') RETURNING card_id)
    INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number) SELECT 3, card_id, set_id, '1' FROM s, c`);
  await open(page, app, "/sets?game=magic&part=released");
  const list = panel(page, "Already out");
  const total = Number((await page.getByText(/coming, \d+ already out/).innerText()).match(/(\d+) already/)![1]);
  await list.getByRole("button", { name: /^Show/ }).click();
  await expect(rows(page, "Already out")).toHaveCount(120);
  await list.getByRole("button", { name: /^Show/ }).click();
  await expect(rows(page, "Already out")).toHaveCount(total);
  await expect(page).toHaveURL(/page=3/);
  const months = await list.getByRole("heading", { level: 3 }).allInnerTexts();
  expect(new Set(months).size).toBe(months.length);
  const holes = await list.locator("ul").evaluateAll((all) => all.slice(1).map((ul, i) => Math.round(ul.getBoundingClientRect().top - all[i]!.getBoundingClientRect().bottom)));
  expect(holes.filter((hole) => hole !== 0)).toEqual([]);
  await page.reload();
  await expect(rows(page, "Already out")).toHaveCount(total);
});

test("the sets are found by part, by name, by the Italian code and by what is owned, and the address keeps it", async ({ page, app }) => {
  await open(page, app);
  await expect(page.getByText(/^3 coming, \d+ already out$/)).toBeVisible();
  await expect(rows(page, "Coming").getByRole("link")).toHaveText(["The Hobbit", "Duelists of Tomorrow", "Next Horizon"]); // the closest first
  await expect(rows(page, "Coming").filter({ hasText: "Next Horizon" })).toContainText("180 cards so far");
  await expect(rows(page, "Already out").first()).toContainText(/Chimera Duelists\s*New/);
  await page.getByRole("searchbox", { name: "Search by name or code" }).fill("LDD-I");
  await expect(rows(page, "Already out").getByRole("link")).toHaveText(["Legend of Blue Eyes White Dragon"]);
  await expect(panel(page, "Coming")).toBeHidden();
  await expect(page).toHaveURL(/search=LDD-I/);
  await page.reload();
  await expect(rows(page, "Already out").getByRole("link")).toHaveText(["Legend of Blue Eyes White Dragon"]);
  await page.getByText("Coming", { exact: true }).first().click();
  await expect(page.getByText("No set matches these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(page).toHaveURL("/sets");
  await expect(rows(page, "Coming")).toHaveCount(3);
  await page.getByRole("switch", { name: "Only the ones I own" }).click();
  await expect(panel(page, "Coming")).toBeHidden();
  await expect(rows(page, "Already out")).toHaveCount(await rows(page, "Sets you have cards of").count());
  await rows(page, "Already out").getByRole("link", { name: "151" }).click();
  await expect(page.getByRole("heading", { name: "151", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("switch", { name: "Only the ones I own" })).toBeChecked();
});

test("a reminder is set and taken back, and the page of the set has the same one", async ({ page, app }) => {
  const reminders = () => app.sql("SELECT slug FROM portfolio.set_reminder JOIN catalog.card_set USING (set_id) JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' ORDER BY 1");
  await open(page, app);
  await expect(page.getByRole("button", { name: "Remind me about The Hobbit" })).toHaveAttribute("aria-pressed", "true");
  const button = page.getByRole("button", { name: "Remind me about Next Horizon" });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(message(page, "Reminder set for Next Horizon. It comes out on")).toBeVisible();
  expect(await reminders()).toEqual([{ slug: "hob" }, { slug: "me09" }]);
  await rows(page, "Coming").getByRole("link", { name: "Next Horizon" }).click();
  await expect(page.getByText("The cards are not known yet")).toBeVisible();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await message(page, "Reminder set").getByRole("button", { name: "Undo" }).click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  expect(await reminders()).toEqual([{ slug: "hob" }]);
});

test("a place is a card or a version, and what the source does not list yet is said", async ({ page, app }) => {
  await open(page, app, await addressOf(app, "legend-of-blue-eyes-white-dragon"));
  const completion = panel(page, "Completion");
  await expect(completion).toContainText("25%");
  await expect(completion).toContainText("1 of 4 cards");
  await expect(completion).toContainText(/Cost to complete it\s*€89\.30\s*3 missing cards, cheapest version of each/); // 85 + 4 + 0.30
  await expect(page.getByRole("radio", { name: /^All\s*4$/ })).toBeChecked();
  await page.getByText("Every version", { exact: true }).click();
  await expect(completion).toContainText("1 of 9 versions");
  await expect(page.getByRole("radio", { name: /^Missing\s*8$/ })).toBeVisible();
  await expect(page).toHaveURL(/count=version/);
  await page.reload();
  await expect(completion).toContainText("1 of 9 versions");
  await page.getByText("One per card", { exact: true }).click();
  // two more codes for a card that is there, as the real set has for most of its cards
  await app.sql(`INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number) SELECT game_id, card_id, set_id, unnest('{LOB-EN001,LOB-E001}'::text[]) FROM catalog.printing WHERE collector_number = 'LOB-001'`);
  await page.reload();
  await expect(completion).toContainText("1 of 4 cards");
  await expect(completion).toContainText(/there are 7, which begin with LOB-, LOB-E,? and LOB-EN/);

  await open(page, app, await addressOf(app, "sv03.5"));
  await expect(page.getByText("207 (165 without the secret ones)")).toBeVisible();
  await expect(completion).toContainText("2 of 207 numbers");
  await expect(completion).toContainText("The source counts 199 more cards, and does not list them yet.");
  // every card that is listed is owned: the set is still not complete
  await app.sql(`INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) SELECT DISTINCT ON (printing_id) (SELECT user_id FROM portfolio.app_user WHERE username = 'mario'), variant_id, 'ja', 'NM'
                   FROM catalog.printing_variant JOIN catalog.printing USING (printing_id) JOIN catalog.card_set USING (set_id) WHERE slug = 'sv03.5'`);
  await app.sql("INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', current_date FROM portfolio.holding WHERE lang_code = 'ja' AND quantity = 0");
  await page.reload();
  await expect(completion).toContainText("8 of 207 numbers");
  await expect(completion).toContainText("You have every card that is listed so far");
  await expect(page.getByRole("button", { name: "Copy the missing ones" })).toBeHidden();

  await open(page, app, await addressOf(app, "duelists-of-tomorrow"));
  await expect(completion).toContainText(/Cost to complete it\s*No price\s*1 missing card/);
});

test("a set with every card is complete, and has nothing to copy or to wish", async ({ page, app }) => {
  await app.sql(`WITH h AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
                   SELECT DISTINCT ON (printing_id) (SELECT user_id FROM portfolio.app_user WHERE username = 'mario'), variant_id, 'en', 'NM'
                     FROM catalog.printing_variant JOIN catalog.printing USING (printing_id) JOIN catalog.card_set USING (set_id) WHERE slug = 'dark-booster-18' RETURNING holding_id)
                 INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', current_date FROM h`);
  await open(page, app, await addressOf(app, "dark-booster-18"));
  await expect(panel(page, "Completion")).toContainText("100%");
  await expect(panel(page, "Completion")).toContainText("The set is complete");
  await expect(page.getByRole("button", { name: /the missing ones/ })).toHaveCount(0);
});

test("the missing cards go to the wishlist, for the collection that completes the set, and come back with one press", async ({ page, app }) => {
  await open(page, app, `${await addressOf(app, "sv03.5")}?show=missing`);
  const before = [{ number: "151", version: false, goes: null }];
  expect(await wishes(app, "sv03.5")).toEqual(before);
  await page.getByRole("button", { name: "Add Vulpix to the wishlist" }).click();
  await expect(page.getByRole("button", { name: "Remove Vulpix from the wishlist" })).toBeVisible();
  expect(await wishes(app, "sv03.5")).toEqual([{ number: "037", version: false, goes: "Blue 151" }, ...before]);
  await page.getByRole("button", { name: "Add the missing ones to the wishlist" }).dblclick();
  await expect(message(page, "4 cards added to the wishlist")).toBeVisible();
  await expect(page.getByRole("button", { name: "The missing ones are in the wishlist" })).toBeVisible();
  const all = await wishes(app, "sv03.5");
  expect(all.map(({ number }) => number)).toEqual(["037", "151", "165", "173", "193", "205"]);
  expect(all.filter(({ goes }) => goes === "Blue 151")).toHaveLength(5);
  await message(page, "4 cards added").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Add the missing ones to the wishlist" })).toBeVisible();
  await page.getByRole("button", { name: "Remove Vulpix from the wishlist" }).click();
  await expect(page.getByRole("button", { name: "Add Vulpix to the wishlist" })).toBeVisible();
  expect(await wishes(app, "sv03.5")).toEqual(before);

  await page.getByText("Every version", { exact: true }).click();
  await page.getByRole("button", { name: "Add Vulpix to the wishlist" }).nth(1).click();
  await expect.poll(() => wishes(app, "sv03.5")).toEqual([{ number: "037", version: true, goes: "Blue 151" }, ...before]);
});

test("the missing cards are copied as a message, with their prices when they are asked for", async ({ page, app }) => {
  // The page is on plain http, where there is no clipboard, so the old command does it.
  await page.addInitScript(() => document.addEventListener("copy", (event) => { (window as unknown as { copied: string }).copied = (event.target as HTMLTextAreaElement).value; }));
  const copied = () => page.evaluate(() => (window as unknown as { copied?: string }).copied?.split("\n"));
  await open(page, app, await addressOf(app, "legend-of-blue-eyes-white-dragon"));
  await page.getByRole("button", { name: "Copy the missing ones" }).click();
  await expect(message(page, "3 missing ones copied")).toBeVisible();
  expect(await copied()).toEqual(["Legend of Blue Eyes White Dragon (LOB): 3 cards missing", "LOB-001 Blue-Eyes White Dragon", "LOB-010 Hitotsu-Me Giant", "LOB-E005 Celtic Guardian"]);
  await page.getByRole("switch", { name: "With prices" }).click();
  await page.getByRole("button", { name: "Copy the missing ones" }).click();
  await expect.poll(copied).toContain("LOB-001 Blue-Eyes White Dragon, from €85.00");
});

test("the list starts as the setting says, and both views open the card that they show", async ({ page, app }) => {
  await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || '{\"cardView\": \"table\"}' WHERE username = 'mario'");
  const address = await addressOf(app, "legend-of-blue-eyes-white-dragon");
  await open(page, app, address);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("row", { name: /LOB-005/ })).toContainText(/Dark Magician.*Ultra Rare.*4/);
  await accessible(page);
  await page.getByText("Grid", { exact: true }).click();
  await expect(page).toHaveURL(`${address}?view=grid`);
  await page.getByRole("link", { name: /Celtic Guardian.*LOB-E005.*Missing/ }).click();
  await expect(page.getByRole("heading", { name: "Celtic Guardian", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("link", { name: /Celtic Guardian.*LOB-E005.*Missing/ })).toBeVisible();
});

test("an address without a set says so", async ({ page, app }) => {
  for (const id of ["999999", "nothing"]) {
    await open(page, app, `/sets/${id}`);
    await expect(page.getByRole("heading", { name: "This set does not exist" })).toBeVisible();
  }
});
