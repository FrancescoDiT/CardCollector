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

/** Everything that the page waits for is there. */
async function open(page: Page, app: App, { address, who, ready }: (typeof PAGES)[number]) {
  if (who) await signedIn(page.context(), app, who);
  await page.goto(address);
  await expect(page.getByRole("heading", { name: ready, level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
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
