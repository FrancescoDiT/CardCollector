import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

/** A press is heard only when the code of the page is running, a moment after the page is seen. */
async function open(page: Page, app: App, address = "/analytics") {
  await signedIn(page.context(), app, "mario");
  await page.goto(address);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: /nalytics$/, level: 1 })).toBeVisible();
}
const panel = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title, level: 2 }) });
/** The number under one of the names at the top of the page. */
const figure = (page: Page, name: string) => page.getByRole("main").locator("div", { has: page.locator("dt", { hasText: name }) }).last().locator("dd").first();
const cents = (text: string) => Math.round(Number(text.replace(/[^\d.-]/g, "")) * 100) * (text.includes("−") ? -1 : 1);
const rows = async (page: Page, title: string) => {
  await panel(page, title).getByRole("button", { name: "Show as table" }).click();
  return panel(page, title).getByRole("row").evaluateAll((all) => all.map((row) => [...row.querySelectorAll("th, td")].map((cell) => (cell as HTMLElement).innerText)));
};

test("prices and cards explain the whole change, and the tables have the numbers of the charts", async ({ page, app }) => {
  await open(page, app, "/analytics?days=30");
  const value = (await rows(page, "Value over time")).slice(1).map(([, amount]) => cents(amount!));
  expect(value).toHaveLength(31); // the evening before the period is in it, because everything is compared with that one
  const [prices, cards] = [cents(await figure(page, "Price changes").innerText()), cents(await figure(page, "Cards added or removed").innerText())];
  expect(prices + cards).toBe(value[0]! - value.at(-1)!);

  const added = (await rows(page, "Cards added")).slice(1).map((cells) => Number(cells.at(-1)));
  expect(added.reduce((sum, copies) => sum + copies, 0)).toBe(Number(await figure(page, "Copies added").innerText()));
  expect((await panel(page, "Where cards come from and go").getByRole("row").last().allInnerTexts())[0]).toMatch(new RegExp(`^Total\\s+${await figure(page, "Copies added").innerText()}\\s+${await figure(page, "Copies removed").innerText()}`));
});

test("the period is one of the four, or two days of the calendar, and stays in the address", async ({ page, app }) => {
  await open(page, app, "/analytics?game=magic");
  await expect(page.getByRole("radio", { name: "1 year" })).toBeChecked();
  await expect(page.getByText("so the period is shorter than you asked")).toBeVisible();
  await page.getByRole("radio", { name: "30 days" }).click();
  await expect(page).toHaveURL("/analytics?game=magic&days=30");
  await expect(page.getByText("so the period is shorter than you asked")).toBeHidden();

  await page.getByRole("button", { name: /^Choose the two dates/ }).click();
  await page.getByRole("button", { name: "Go to the Previous Month" }).click();
  const day = (n: number) => page.getByRole("dialog").getByRole("button", { name: new RegExp(`\\b${n}(st|nd|rd|th)? `) }).first();
  await day(20).click();
  await expect(page.getByRole("dialog")).toContainText("Now choose the last day");
  await day(10).click(); // the days can be chosen in any order
  await expect(page).toHaveURL(/\/analytics\?game=magic&from=\d{4}-\d\d-10&to=\d{4}-\d\d-20$/);
  await expect(page.getByRole("heading", { name: /^What you owned on 20 / })).toBeVisible();
  await expect(page.getByRole("radio", { checked: true }).filter({ hasText: /days|months|year/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^What you owned on 20 / })).toBeVisible();
});

test("a day whose prices never arrived says so, on the chart and in the table", async ({ page, app }) => {
  for (const daysAgo of [6, 5, 3, 2, 1, 0]) {
    await app.sql(
      `INSERT INTO ingest.sync_run (job, source_id, status, source_version, finished_at, stats)
       SELECT 'prices', source_id, 'ok', (current_date - $1::int)::text, now(), '{"game":"pokemon"}' FROM ingest.source WHERE code = 'cardmarket'`, [daysAgo]);
  }
  await open(page, app, "/analytics?game=pokemon&days=7");
  await expect(panel(page, "Value over time")).toContainText("An empty dot marks a day whose prices never arrived");
  await expect(panel(page, "Value over time").locator("[data-old]")).toHaveCount(1);
  expect((await rows(page, "Value over time")).filter(([day]) => day!.includes("prices of the days before"))).toHaveLength(1);
});

test("hidden values are nowhere in the page, also in the tables", async ({ page, app }) => {
  await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || '{\"hideValues\": true}' WHERE username = 'mario'");
  await open(page, app, "/analytics?days=90");
  await page.getByRole("radio", { name: "Value", exact: true }).click();
  for (const button of await page.getByRole("button", { name: "Show as table" }).all()) await button.focus();
  while (await page.getByRole("button", { name: "Show as table" }).count()) await page.getByRole("button", { name: "Show as table" }).first().click();
  // The smallest price of the rises is a limit of the app, not an amount of the person.
  const text = (await page.getByRole("main").innerText()).replace(/Cards under €1\.00/, "");
  expect(text.match(/[€$]\s?\d[\d.,]*/g)).toBeNull();
});

test("without cards the page says what to do, and has no period to choose", async ({ page, app }) => {
  await app.sql("INSERT INTO portfolio.app_user (username) VALUES ('empty')");
  await app.sql("INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT sha256('empty'::bytea), user_id, now() + interval '1 day' FROM portfolio.app_user WHERE username = 'empty'");
  await page.context().addCookies([{ name: "cardcollector-session", value: "empty", url: app.url }]);
  await page.goto("/analytics");
  await expect(page.getByText("Nothing to analyse yet")).toBeVisible();
  await expect(page.getByRole("radio", { name: "30 days" })).toBeHidden();
});
