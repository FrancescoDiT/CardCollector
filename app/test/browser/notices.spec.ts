import type { Browser, Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { accessible, expect, NEW, PASSWORD, signedIn, test, type App } from "./app.ts";

async function open(page: Page, app: App, address = "/", who: "mario" | "anna" = "mario") {
  await signedIn(page.context(), app, who);
  await page.goto(address);
  await page.waitForLoadState("networkidle");
}
const bell = (page: Page) => page.getByRole("button", { name: /^News/ });
/** How many lines the bell says are to read. */
const toRead = async (page: Page) => Number((await bell(page).getAttribute("aria-label"))!.match(/(\d+) to read/)?.[1] ?? 0);
const news = (page: Page) => page.getByRole("dialog", { name: "News" });
const group = (page: Page, name: string) => news(page).getByRole("region", { name });
/** The window goes away and comes back in front. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("the lines are the same on two devices, and one that is opened from the overview is read", async ({ page, app, browser }: { page: Page; app: App; browser: Browser }) => {
  await open(page, app);
  await expect.poll(() => toRead(page)).toBeGreaterThan(3);
  const all = await toRead(page);
  const other = await (await browser.newContext({ baseURL: app.url })).newPage();
  await open(other, app, "/cards");
  await expect.poll(() => toRead(other)).toBe(all);

  await page.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
  await page.getByRole("main").getByRole("link", { name: /Sephiroth.*you asked for/ }).click();
  await expect(page.getByRole("heading", { name: /Sephiroth/, level: 1 })).toBeVisible();
  await expect.poll(() => toRead(page)).toBe(all - 1);
  expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true); // without a reload

  await comeBack(other);
  await expect.poll(() => toRead(other)).toBe(all - 1);
  await bell(other).click();
  await expect(group(other, "Price alerts reached").getByRole("link", { name: /Sephiroth.*On \d+ \w+ €55\.00, you asked for €60\.00 or less/s })).not.toContainText("To read");
  await expect(group(other, "Just out").getByRole("link", { name: /Chimera Duelists/ })).toContainText("To read");
  await expect(group(other, "Your other reminders")).toContainText(/The Hobbit\s*Out in 12 days/); // in 14 days too, but its game is switched off
  await expect(group(other, "Just announced")).toContainText(/Next Horizon\s*Out in 40 days/);
  await accessible(other);
  await group(other, "Just out").getByRole("link", { name: /Chimera Duelists/ }).click();
  await expect(other.getByRole("heading", { name: "Chimera Duelists", level: 1 })).toBeVisible();
  await expect(news(other)).toBeHidden();
  await expect.poll(() => toRead(other)).toBe(all - 2);
  await other.context().close();
});

test("with a hundred lines of one kind, two presses read them all", async ({ page, app }) => {
  await app.sql("DELETE FROM portfolio.set_notification");
  await app.sql(`
    WITH s AS (INSERT INTO catalog.card_set (game_id, slug, code, name, set_type, released_on, card_count) SELECT 3, 'many-' || n, 'm' || n, 'Many ' || n, 'expansion', current_date - 2, 10 FROM generate_series(1, 100) n RETURNING set_id),
         c AS (INSERT INTO catalog.card (game_id, name) VALUES (3, 'One of many') RETURNING card_id),
         p AS (INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number) SELECT 3, card_id, set_id, '1' FROM s, c)
    INSERT INTO portfolio.set_notification (user_id, set_id, kind) SELECT user_id, set_id, 'released' FROM s, portfolio.app_user WHERE username = 'mario'`);
  await open(page, app, "/history?game=magic");
  await expect.poll(() => toRead(page)).toBeGreaterThanOrEqual(100);
  await bell(page).click();
  const readAll = news(page).getByRole("button", { name: "Mark all as read" });
  await readAll.click();
  await expect.poll(() => toRead(page)).toBe(40);
  await expect(group(page, "Just out").getByText("To read")).toHaveCount(40);
  await readAll.click();
  await expect.poll(() => toRead(page)).toBe(0);
  await expect(readAll).toBeHidden();
  await expect(news(page)).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.closest("[role=dialog]") !== null)).toBe(true); // the keyboard is still in the window
});

test("a new account is a line for the administrator only, and a later one is unread again", async ({ page, app, browser }) => {
  const register = async (name: string) => {
    const guest = await browser.newContext({ baseURL: app.url });
    const door = await guest.newPage();
    await door.goto("/register");
    await door.getByLabel("User name").fill(name);
    await door.getByLabel("Password", { exact: true }).fill(NEW);
    await door.getByRole("button", { name: "Create the account" }).click();
    await expect(door.getByRole("heading", { name: `Hello, ${name}` })).toBeVisible();
    await guest.close();
  };
  await open(page, app, "/cards?game=pokemon");
  await bell(page).click();
  await news(page).getByRole("button", { name: "Mark all as read" }).click();
  await expect.poll(() => toRead(page)).toBe(0);
  await page.keyboard.press("Escape");
  for (const name of ["luigi", "peach"]) {
    await register(name);
    await comeBack(page);
    await expect.poll(() => toRead(page)).toBe(1);
    await bell(page).click();
    await expect(group(page, "New accounts").getByRole("link", { name: new RegExp(`${name}.*To read`, "s") })).toContainText(/Account made on \d+ \w+ \d{4}/);
    await news(page).getByRole("button", { name: "Mark all as read" }).click();
    await expect.poll(() => toRead(page)).toBe(0);
    await page.keyboard.press("Escape");
  }
  await bell(page).click();
  await group(page, "New accounts").getByRole("link", { name: /luigi/ }).click();
  await expect(page).toHaveURL(/\/settings\?game=pokemon#account$/);
  await expect(page.getByRole("heading", { name: "Account", exact: true })).toBeInViewport();

  await page.context().clearCookies();
  await open(page, app, "/", "anna");
  await bell(page).click();
  await expect(group(page, "Just out")).toBeVisible();
  await expect(group(page, "New accounts")).toBeHidden();
});

test("a nightly dump that fails is told to the administrator until it works again", async ({ page, app }) => {
  const dump = (status: string, days: number) => app.sql("INSERT INTO ingest.sync_run (job, status, started_at, finished_at) VALUES ('backup', $1, now() - $2 * interval '1 day', now() - $2 * interval '1 day')", [status, days]);
  await dump("ok", 3);
  for (const days of [2, 1, 0.1]) await dump("failed", days);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  const problems = () => asked.filter((url) => url.includes("health.problems"));

  await open(page, app);
  await expect(bell(page)).toHaveAccessibleName(/problems? on the server$/);
  await bell(page).click();
  const line = group(page, "On the server").getByRole("listitem").filter({ hasText: "The nightly dump of the database is not made any more." });
  await expect(line).toContainText(/It worked the last time on .*\d{4}.*docker compose logs backup/s);
  await expect(news(page).getByRole("region").first()).toHaveAccessibleName("On the server");
  await accessible(page);
  await news(page).getByRole("button", { name: "Mark all as read" }).click();
  await expect.poll(() => toRead(page)).toBe(0);
  await expect(line).toBeVisible();
  await dump("ok", 0);
  await comeBack(page);
  await expect(line).toBeHidden();
  expect(problems().length).toBeGreaterThan(1);

  asked.length = 0;
  await dump("failed", -0.001);
  await app.sql("DELETE FROM ingest.sync_run WHERE status = 'ok'");
  await page.context().clearCookies();
  await open(page, app, "/", "anna");
  await expect.poll(() => toRead(page)).toBeGreaterThan(0);
  await expect(bell(page)).toHaveAccessibleName(/^News, \d+ to read$/);
  expect(problems()).toEqual([]);
});

test("a kind of notice that is switched off is not in the bell any more", async ({ page, app }) => {
  await open(page, app, "/settings");
  const switches = page.locator("#notices").getByRole("switch");
  await expect(switches).toHaveCount(6); // Pokémon has only one
  const yugioh = page.locator("#notices").getByRole("group", { name: "Yu-Gi-Oh!" });
  await expect(page.locator("#notices").getByRole("group", { name: "Magic" }).getByRole("switch", { name: "Announced" })).not.toBeChecked();
  const all = await toRead(page);
  await yugioh.getByRole("switch", { name: "Released" }).click();
  await expect.poll(() => toRead(page)).toBe(all - 1);
  await page.locator("#notices").getByRole("switch", { name: "Prices" }).click();
  await expect.poll(() => toRead(page)).toBe(all - 3);
  await bell(page).click();
  await expect(group(page, "Just announced")).toBeVisible();
  await expect(news(page)).not.toContainText(/Chimera Duelists|Sephiroth|Lightning Bolt/);
});

test("the calendar has its address and its file, and the old address stops at once", async ({ page, app, browser }) => {
  await app.sql("UPDATE portfolio.app_user SET calendar_token = NULL");
  await open(page, app, "/sets?game=pokemon", "anna");
  await page.getByRole("button", { name: "Add to your calendar" }).click();
  const window = page.getByRole("dialog", { name: "Releases in your calendar" });
  await expect(window.getByText("1 release, 1 still to come")).toBeVisible(); // the game that is chosen
  await window.getByRole("checkbox", { name: "Yu-Gi-Oh!" }).click();
  await expect(window.getByText("4 releases, 2 still to come")).toBeVisible();
  await window.getByRole("button", { name: "Create the address" }).click();
  const field = window.getByRole("textbox", { name: "Private address" });
  await expect(field).toHaveValue(new RegExp(`^${app.url}/api/calendar/[0-9a-f-]{36}\\?games=yugioh%2Cpokemon&lang=en$`));
  await accessible(page);

  /** What a calendar program gets, which has no session. */
  const program = await (await browser.newContext({ baseURL: app.url })).newPage();
  await program.goto("/login");
  const get = (address: string) => program.evaluate(async (from) => {
    const answer = await fetch(from);
    return { status: answer.status, type: answer.headers.get("content-type"), text: await answer.text() };
  }, address);
  const first = await field.inputValue();
  const { status, type, text } = await get(first);
  expect([status, type]).toEqual([200, "text/calendar; charset=utf-8"]);
  expect(text.match(/^SUMMARY:.*$/gm)).toHaveLength(4);
  expect(text).toMatch(/Next Horizon[\s\S]*URL.*\/sets\/\d+/);
  expect(text).not.toMatch(/anna|Red|Dark Magician/);

  const [download] = await Promise.all([page.waitForEvent("download"), window.getByRole("button", { name: "Download the file" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  expect((await readFile(await download.path(), "utf8")).match(/BEGIN:VEVENT/g)).toHaveLength(4);

  await window.getByRole("button", { name: "Replace" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Replace the address" }).click();
  await expect(field).not.toHaveValue(first);
  const second = await field.inputValue();
  const gone = await get(first);
  expect(gone.status).toBe(404);
  expect((await get(second)).status).toBe(200);
  expect(await get(second.replace(/calendar\/[^?]+/, "calendar/nothing"))).toEqual(gone); // a wrong code has the same answer as an old one

  await window.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove the address" }).click();
  await expect(window.getByRole("button", { name: "Create the address" })).toBeVisible();
  expect((await get(second)).status).toBe(404);

  await window.getByRole("button", { name: "Create the address" }).click();
  const third = await field.inputValue();
  expect((await get(third)).status).toBe(200);
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete the account" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Current password" }).fill(PASSWORD);
  await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
  await expect(page).toHaveURL(/login/);
  expect((await get(third)).status).toBe(404);
});
