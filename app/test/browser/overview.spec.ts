import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

/** A press is heard only when the code of the page is running, a moment after the page is seen. */
async function open(page: Page, app: App, address = "/") {
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
  await page.waitForLoadState("networkidle");
}
const panel = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title, level: 2 }) });
const titles = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 });

test("the value of today is the one of the card list and the last point of the chart", async ({ page, app }) => {
  await open(page, app, "/cards?view=table");
  const value = page.getByRole("main").getByText(/^€[\d,]+$/).first();
  const list = await value.innerText();
  await open(page, app);
  await expect(page.getByRole("heading", { name: "Your collection", level: 1 })).toBeVisible();
  await expect(page.getByText("19 copies, 10 different cards", { exact: true })).toBeVisible();
  await expect(panel(page, "Total value").getByText(list, { exact: true })).toBeVisible();
  await panel(page, "Total value").getByRole("button", { name: "Show as table" }).click();
  const today = await panel(page, "Total value").getByRole("row").nth(1).getByRole("cell").last().innerText();
  expect(`€${Math.round(Number(today.replace(/[€,]/g, ""))).toLocaleString("en")}`).toBe(list);
});

test("the overview, the list, the analytics and the collections say the same totals", async ({ page, app }) => {
  const main = page.getByRole("main");
  for (const address of ["/", "/cards", "/analytics"]) {
    await open(page, app, address);
    await expect(main.getByText("19 copies, 10 different cards", { exact: true }).first(), address).toBeVisible();
    await expect(main.getByText("€2,106.00", { exact: true }).first(), address).toBeAttached(); // the whole amount, for a screen reader
  }
  await open(page, app, "/collections");
  const fact = async (name: string) => Number((await main.locator("div", { has: page.locator("dt").getByText(name, { exact: true }) }).last().locator("dd").first().innerText()).match(/\d+/)![0]);
  expect(await fact("Copies owned")).toBe(19);
  expect((await fact("In collections")) + (await fact("Free"))).toBe(19);
  const covers = (await main.getByRole("link").allInnerTexts()).map((text) => text.match(/(\d+) cop(?:y|ies)\s+(?:€([\d,]+))?/)).filter((found) => found !== null);
  expect(covers.reduce((sum, [, copies]) => sum + Number(copies), 0)).toBe(await fact("In collections"));
  await expect(main.getByText(`€${covers.reduce((sum, [, , value]) => sum + Number(value?.replace(",", "") ?? 0), 0)}`, { exact: true })).toBeVisible();
});

test("the chosen period is in the address, for a reload and for Back", async ({ page, app }) => {
  await open(page, app);
  const added = panel(page, "Total value").locator("div", { has: page.locator("dt", { hasText: "Copies added" }) }).last();
  await expect(page.getByRole("radio", { name: "1 year" })).toBeChecked();
  await page.getByRole("radio", { name: "30 days" }).click();
  await expect(added).toContainText("in 30 days");
  const inThirty = await added.innerText();
  await expect(page).toHaveURL("/?days=30");
  await page.reload();
  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
  await expect.poll(() => added.innerText()).toBe(inThirty);
  await page.getByRole("button", { name: /^Magic/ }).last().click(); // the tile of the game keeps the period
  await expect(page).toHaveURL("/?days=30&game=magic");
  await expect(page.getByRole("heading", { name: "Magic", level: 1 })).toBeVisible();
  await expect(titles(page).filter({ hasText: "Expansion completion" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Your collection", level: 1 })).toBeVisible();
  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
});

test("a price that was reached is in the first page, and opens the version of its alert", async ({ page, app }) => {
  await open(page, app);
  const look = panel(page, "Worth a look");
  await expect(look.getByRole("link")).toHaveCount(3); // the alert, the wish, "View all"
  const [alert] = await app.sql<{ variant: string }>("SELECT variant_id::text AS variant FROM portfolio.price_alert JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' AND triggered_on IS NOT NULL");
  await look.getByRole("link", { name: /Sephiroth/ }).click();
  await expect(page).toHaveURL(new RegExp(`/cards/\\d+\\?variant=${alert!.variant}$`));
  await expect.poll(() => app.sql("SELECT 1 FROM portfolio.price_alert JOIN portfolio.app_user USING (user_id) WHERE username = 'mario' AND read_at IS NOT NULL")).toHaveLength(1);
});

test("the page opens as the settings say", async ({ page, app }) => {
  for (const [home, first] of [["binder", ["Most valuable cards", "Total value"]], ["value", ["Total value", "Worth a look"]], ["releases", ["Set releases", "Total value"]]] as const) {
    await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || jsonb_build_object('home', $1::text) WHERE username = 'mario'", [home]);
    await open(page, app);
    await expect.poll(async () => (await titles(page).allInnerTexts()).slice(0, 2)).toEqual(first);
    await expect(titles(page).filter({ hasText: "Set releases" })).toHaveCount(1);
  }
});

test("without cards there is where to start, and the first copy starts the history", async ({ page, app }) => {
  await app.sql("INSERT INTO portfolio.app_user (username) VALUES ('empty')");
  await app.sql("INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT sha256('empty'::bytea), user_id, now() + interval '1 day' FROM portfolio.app_user WHERE username = 'empty'");
  await page.context().addCookies([{ name: "cardcollector-session", value: "empty", url: app.url }]);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hello, empty" })).toBeVisible();
  await expect(titles(page).filter({ hasText: "Set releases" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Add cards" }).click();
  await expect(page.getByRole("combobox", { name: "Card name or code" })).toBeFocused();

  await app.sql(`
    WITH one AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
      SELECT user_id, max(variant_id), 'en', 'NM' FROM portfolio.app_user, market.price_current JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing USING (printing_id) JOIN catalog.game USING (game_id)
       WHERE username = 'empty' AND code = 'magic' GROUP BY 1 RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', current_date FROM one`);
  await page.goto("/?game=pokemon");
  await expect(page.getByText("No Pokémon cards yet")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Show all games" }).click();
  await expect(page.getByRole("heading", { name: "Your collection", level: 1 })).toBeVisible();
  await expect(panel(page, "Total value")).toContainText("The chart grows from tomorrow");
});
