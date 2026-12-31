// Every page of the app opens, and every link that a page shows leads to a page that exists.
import type { Page } from "@playwright/test";
import { readdir } from "node:fs/promises";
import { expect, signedIn, test } from "./app.ts";

/** The pages of the app as Next.js finds them: "/cards/[printingId]" for `src/app/(app)/cards/[printingId]/page.tsx`. */
async function pagesOfTheApp(area: string) {
  const files = await readdir(new URL(`../../src/app/${area}`, import.meta.url), { recursive: true });
  return files.filter((file) => /(^|\/)page\.tsx$/.test(file)).map((file) => `/${file.replace(/\/?page\.tsx$/, "")}`);
}
const matches = (page: string, address: string) => new RegExp(`^${page.replace(/\[\w+\]/g, "[^/]+")}(\\?|$)`).test(address);

/** Where the links are not all on the page as it opens: other views, other tabs, a wish, an import. */
const VIEWS = [
  "/", "/?game=pokemon", "/cards?view=table", "/cards?view=binder", "/collections?tab=flow", "/collections/60002?view=table", "/collections/60003?view=grid", "/sets?part=coming",
  "/sets/20015?view=table", "/sets/custom/70001?view=table", "/wishlist?tab=alerts", "/trades", "/deleted-users/3?view=collections", "/deleted-users/3?view=movements",
];
/** The words of a page for something that is not there, whatever it is. */
const LOST = /does not exist|not in the catalogue|no longer on the list/;

const hrefs = (page: Page) => page.locator("a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href")!));

/** Opens these pages and all the ones that they lead to, four at a time, and says where each lost one was found. */
async function follow(pages: Page[], starts: readonly string[]) {
  const from = new Map(starts.map((address) => [address, "the start"]));
  const waiting = [...starts];
  const lost: string[] = [];
  let working = 0;
  const add = (address: string, found: string) => {
    const { origin, pathname, searchParams } = new URL(address, "http://app");
    if (origin !== "http://app" || pathname.startsWith("/api/")) return;
    searchParams.delete("game"); // every link carries the chosen one
    const next = `${pathname}${searchParams.size > 0 ? `?${searchParams}` : ""}`;
    if (from.has(next)) return;
    from.set(next, found);
    waiting.push(next);
  };
  await Promise.all(pages.map(async (page) => {
    while (waiting.length > 0 || working > 0) {
      const address = waiting.shift();
      if (address === undefined) {
        await new Promise((done) => setTimeout(done, 50));
        continue;
      }
      working++;
      try {
        await page.goto(address);
        await expect(page.locator("h1").first(), `${address}, a link of ${from.get(address)}`).toBeVisible();
        await expect(page.locator("[aria-busy=true]"), address).toHaveCount(0);
        if ((await page.locator("h1").filter({ hasText: LOST }).count()) > 0) lost.push(`${address}, a link of ${from.get(address)}`);
        for (const href of await hrefs(page)) add(new URL(href, `http://app${address}`).href, address);
      } finally {
        working--;
      }
    }
  }));
  return { seen: [...from.keys()], lost };
}

test("every page opens, and no link leads to a page that does not exist", async ({ page, context, app }) => {
  test.setTimeout(240_000);
  await signedIn(context, app, "mario");
  const mistakes: string[] = [];
  context.on("weberror", (error) => mistakes.push(String(error.error())));

  await page.goto("/");
  await page.getByRole("button", { name: "Menu of mario" }).click();
  await expect(page.getByRole("menuitem", { name: "Deleted users" })).toBeVisible();
  const menu = await hrefs(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^News/ }).click();
  await expect(page.getByRole("dialog").getByRole("link").first()).toBeVisible();
  const bell = await hrefs(page);

  const { seen, lost } = await follow([page, ...(await Promise.all([1, 2, 3].map(() => context.newPage())))], [...new Set([...VIEWS, ...menu, ...bell])]);
  expect(lost).toEqual([]);
  expect((await pagesOfTheApp("(app)")).filter((one) => !seen.some((address) => matches(one, address)))).toEqual([]);
  expect(mistakes).toEqual([]);
});

test("the pages of somebody who has nothing lead somewhere too, and so do the ones before the login", async ({ page, context, app }) => {
  test.setTimeout(120_000);
  const door = await pagesOfTheApp("(door)");
  expect((await follow([page], door)).lost).toEqual([]);
  await app.sql(`WITH made AS (INSERT INTO portfolio.app_user (username) VALUES ('empty') RETURNING user_id)
                 UPDATE auth.session SET user_id = made.user_id FROM made WHERE token_hash = sha256('anna'::bytea)`);
  await signedIn(context, app, "anna");
  const own = (await pagesOfTheApp("(app)")).filter((address) => !address.includes("[") && address !== "/deleted-users");
  await page.goto("/cards");
  await expect(page.getByRole("button", { name: "Menu of empty" })).toBeVisible();
  const lost: string[] = [];
  for (const address of own) {
    await page.goto(address);
    await expect(page.locator("h1").first(), address).toBeVisible();
    await expect(page.locator("[aria-busy=true]"), address).toHaveCount(0);
    const to = (await hrefs(page)).map((href) => new URL(href, "http://app").pathname);
    lost.push(...to.filter((path) => !path.startsWith("/api/") && !own.some((one) => matches(one, path)) && !/^\/(sets|cards)\/\d+$/.test(path)));
  }
  expect(lost).toEqual([]);
});
