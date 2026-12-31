import type { Page } from "@playwright/test";
import { accessible, enter, expect, PASSWORD, signedIn, test, WRONG, type App } from "./app.ts";

type Who = "mario" | "anna" | null;
const PAGES: readonly { address: string; who: Who; ready: string }[] = [
  { address: "/login", who: null, ready: "Sign in" },
  { address: "/register", who: null, ready: "Create your account" },
  { address: "/", who: "anna", ready: "Your collection" },
  { address: "/?game=pokemon", who: "mario", ready: "Pokémon" },
  { address: "/analytics", who: "mario", ready: "Analytics" },
  { address: "/account", who: "anna", ready: "Your account" },
  { address: "/account", who: "mario", ready: "Your account" },
  { address: "/settings", who: "mario", ready: "Settings" },
  { address: "/cards?view=grid", who: "mario", ready: "Cards" },
  { address: "/cards?view=table", who: "mario", ready: "Cards" },
  { address: "/cards?view=binder&lang=it", who: "mario", ready: "Cards" },
  { address: "/cards/add", who: "mario", ready: "Add cards" },
  { address: "/cards/import", who: "mario", ready: "Import a file" },
  { address: "/cards/30044", who: "mario", ready: "Charizard ex" },
  { address: "/collections", who: "mario", ready: "Collections" },
  { address: "/collections?tab=flow", who: "mario", ready: "Collections" },
  { address: "/collections/60002", who: "mario", ready: "Blue 151" }, // the places of missing cards
  { address: "/collections/60003?view=table", who: "mario", ready: "Blue wanted" },
  { address: "/sets", who: "mario", ready: "Sets" },
  { address: "/sets/20015", who: "mario", ready: "151" },
  { address: "/sets/20001?view=table&count=version", who: "mario", ready: "Legend of Blue Eyes White Dragon" },
  { address: "/sets/custom/70001", who: "mario", ready: "Blue list" },
  { address: "/wishlist", who: "mario", ready: "Wishlist" },
  { address: "/wishlist?tab=alerts", who: "mario", ready: "Wishlist" },
  { address: "/trades", who: "mario", ready: "Duplicates to trade" },
  { address: "/history", who: "mario", ready: "History" },
  { address: "/deleted-users", who: "mario", ready: "Deleted users" },
  { address: "/deleted-users/3", who: "mario", ready: "gone" },
  { address: "/deleted-users/3?view=collections", who: "mario", ready: "gone" },
  { address: "/deleted-users/3?view=movements", who: "mario", ready: "gone" },
];

/** The tables that a page waits for. Without the accounts, which every page reads before it is sent. */
const READ = ["holding", "movement", "collection", "collection_item", "place", "wishlist_item", "price_alert", "custom_set", "trade_exclusion", "value_daily"].map((name) => `portfolio.${name}`).join(", ");

/** Everything that the page waits for is there. */
async function whole(page: Page, ready: string) {
  await expect(page.getByRole("heading", { name: ready, level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
}
async function open(page: Page, app: App, { address, who, ready }: (typeof PAGES)[number]) {
  if (who) await signedIn(page.context(), app, who);
  await page.goto(address);
  await whole(page, ready);
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const shape of [{ width: 1280, height: 800 }, { width: 360, height: 740 }]) {
    test.describe(`${colorScheme}, ${shape.width} wide`, () => {
      test.use({ colorScheme, viewport: shape });

      for (const which of PAGES) {
        test(`${which.address} of ${which.who ?? "nobody"} is accessible, stays in its width and makes no mistake`, async ({ page, app }) => {
          const mistakes: string[] = [];
          page.on("pageerror", (error) => mistakes.push(String(error)));
          // The sources of the pictures cannot be reached from here, so the cards show the front that the app draws. The photos of the database have no file.
          page.on("console", (message) => { if (message.type() === "error" && !/\/api\/images\/|\/photos\//.test(message.location().url)) mistakes.push(message.text()); });
          await open(page, app, which);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
          await accessible(page);
          expect(mistakes).toEqual([]);
        });
      }

      test("the windows and the refused forms are accessible", async ({ page, app }) => {
        await page.goto("/login");
        await enter(page, "anna", WRONG);
        await expect(page.getByRole("alert").filter({ hasText: "not correct" })).toBeVisible();
        await accessible(page);
        await signedIn(page.context(), app, "anna");
        await page.goto("/account");
        await page.getByRole("button", { name: "Delete the account" }).click();
        await expect(page.getByRole("dialog")).toContainText("24 copies");
        await accessible(page);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toBeHidden();
        await expect(page.getByRole("button", { name: "Delete the account" })).toBeFocused();
        await page.getByLabel("User name").fill("anna.two");
        await page.locator("#account-password").fill(PASSWORD);
        await app.sql("DELETE FROM auth.session");
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog", { name: "Your session has ended" })).toBeVisible();
        await accessible(page);
      });
    });
  }
}

/** Some pages in each test, because a test for each page would spend its time in starting the app. */
const SHARES = [0, 1, 2, 3, 4].map((n) => PAGES.filter((_, i) => i % 5 === n));

for (const [n, share] of SHARES.entries()) {
  test(`with the values hidden no amount is left in the page, ${n + 1}`, async ({ page, app }) => {
    /** Also what only a screen reader hears, and what is in a field. The limits of a filter and of a list belong to the app, not to the person. */
    const amounts = () => page.evaluate(() => {
      const said = [...document.querySelectorAll("main *")].flatMap((one) => [...["aria-label", "title", "aria-valuetext", "alt"].map((name) => one.getAttribute(name) ?? ""), one instanceof HTMLInputElement ? one.value : ""]);
      return [document.querySelector("main")!.innerText.replace(/Cards under €1\.00/, ""), ...said].join("\n").match(/.*([€$]\s?\d|\d\s?[€$]).*/g) ?? [];
    });
    for (const which of share.filter(({ who }) => who)) {
      await app.sql("UPDATE portfolio.app_user SET ui_settings = ui_settings || '{\"hideValues\": false}'");
      await open(page, app, which);
      await page.getByRole("button", { name: "Hide the values" }).click();
      await expect(page.getByRole("button", { name: "Show the values" }).first()).toBeVisible();
      expect.soft(await amounts(), `${which.address}, hidden with the button`).toEqual([]);
      await expect.poll(() => app.sql("SELECT 1 FROM portfolio.app_user WHERE ui_settings ->> 'hideValues' = 'true'")).toHaveLength(1);
      await open(page, app, which);
      expect.soft(await amounts(), `${which.address}, opened with the values hidden`).toEqual([]);
    }
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 740 } });
    test(`while the database is slow the page has its shape, and says nothing that it does not know, ${n + 1}`, async ({ page, app }) => {
      await page.addInitScript(() => {
        Object.assign(window, { moved: 0 });
        new PerformanceObserver((list) => { for (const { value } of list.getEntries() as unknown as { value: number }[]) (window as unknown as { moved: number }).moved += value; }).observe({ type: "layout-shift", buffered: true });
      });
      for (const which of share) {
        let slow = true;
        const held = app.sql(`BEGIN; LOCK TABLE ${READ} IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(0.9); COMMIT`).then(() => { slow = false; });
        if (which.who) await signedIn(page.context(), app, which.who);
        await page.goto(which.address, { waitUntil: "commit" });
        await expect(page.getByRole("main")).toBeVisible();
        const { waits, early } = await page.evaluate(() => {
          const main = document.querySelector("main")!;
          return { waits: main.querySelector("[aria-busy=true]") !== null, early: [main.querySelector("[data-slot=empty]")?.textContent, ...(main.innerText.match(/^.*(?<![\d.,])0(?![\d.,]| of \d+ characters).*$/gm) ?? [])].filter(Boolean) };
        });
        if (waits && slow) expect.soft(early, `what ${which.address} says without its data`).toEqual([]);
        await held;
        await whole(page, which.ready);
        expect.soft(await page.evaluate(() => (window as unknown as { moved: number }).moved), `how much ${which.address} moves`).toBeLessThan(0.1); // from here on a person notices it, says the measure of the browsers
      }
    });
  });
}
