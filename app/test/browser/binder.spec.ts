// The pages of the binder in Cards: every way to turn them, and what is left when they have landed.
import type { Page } from "@playwright/test";
import { accessible, expect, signedIn, test } from "./app.ts";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

test.beforeEach(async ({ app, context }) => {
  // Enough different cards for more than eight pages, which is what one answer has.
  await app.sql(`WITH mario AS (SELECT user_id FROM portfolio.app_user WHERE username = 'mario'), more AS (
      INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
      SELECT user_id, variant_id, 'en', 'NM' FROM mario, catalog.printing_variant v
       WHERE NOT EXISTS (SELECT FROM portfolio.holding h WHERE h.user_id = mario.user_id AND h.variant_id = v.variant_id) RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'purchase', current_date FROM more`);
  await signedIn(context, app, "mario");
});

const open = async (page: Page) => {
  await page.goto("/cards?view=binder");
  const binder = page.getByRole("region", { name: "Binder pages" });
  await expect(binder.getByRole("link").first()).toBeVisible();
  // A page is seen a moment before React hears it, and on a slow computer the first move of the mouse would be lost
  await binder.locator("[data-page='0']").evaluate(async (sheet) => { while (!Object.keys(sheet).some((key) => key.startsWith("__reactProps"))) await new Promise(requestAnimationFrame); });
  const { x, y, width, height } = (await binder.locator("[data-page='0']").locator("../..").boundingBox())!;
  return { binder, title: binder.locator("p").first(), edge: { left: [x + 8, y + height / 2] as const, right: [x + width - 8, y + height / 2] as const, middle: [x + width / 2, y + 40] as const } };
};
/** Every page lies down, and only the open ones can be reached. */
const landed = async (page: Page, first: number) => {
  await expect(page.locator(".curl-strip")).toHaveCount(0);
  await expect(page.locator("[data-page][style]")).toHaveCount(0);
  await expect(page.locator("[data-page]:not([inert])").first()).toHaveAttribute("data-page", String(first - 1));
};

test("the edge, the arrows and the keys turn the pages, and five quick clicks are five pages", async ({ page }) => {
  const { binder, title, edge } = await open(page);
  await page.mouse.move(...edge.right);
  await expect(binder.locator("[data-lifted]")).toHaveCount(1);
  await page.mouse.click(...edge.right);
  await expect(title).toContainText("Pages 3 and 4");
  await page.mouse.move(...edge.middle);
  await landed(page, 3);
  const tall = await page.evaluate(() => document.documentElement.scrollHeight);

  await binder.getByRole("button", { name: "Previous pages" }).click();
  await expect(title).toContainText("Pages 1 and 2");
  await landed(page, 1);

  await binder.locator("[data-page='1']").getByRole("link").first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(title).toContainText("Pages 3 and 4");
  await expect(binder).toBeFocused(); // the page with the focus has gone
  await landed(page, 3);

  // A computer too busy to draw the pages in time stays on the last ones that it has drawn, and there the clicks are tried again
  await expect(async () => {
    while (!(await title.innerText()).includes("Pages 3 and 4")) await binder.getByRole("button", { name: "Previous pages" }).click();
    await landed(page, 3);
    for (let i = 0; i < 5; i++) await page.mouse.click(...edge.right);
    await expect(title).toContainText("Pages 13 and 14", { timeout: 2_000 });
  }).toPass();
  await page.mouse.click(...edge.left);
  await page.mouse.move(...edge.middle);
  await expect(title).toContainText("Pages 11 and 12");
  await landed(page, 11);
  await expect(binder.locator("[data-page='10']").getByRole("link")).toHaveCount(9); // another answer of the server
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(tall);

  const link = binder.locator("[data-page='11']").getByRole("link").nth(4);
  const address = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${address}$`));
});

test("without motion a page is turned at once, and nothing is wrong for a screen reader", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { title } = await open(page);
  await accessible(page);
  await page.keyboard.press("ArrowRight");
  await expect(title).toContainText("Pages 3 and 4");
  expect(await page.locator(".curl-strip").count()).toBe(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true });
  test("one page, turned with a tap on its edge, and nothing to scroll to the side", async ({ page }) => {
    const { title, edge } = await open(page);
    await expect(title).toHaveText(/Page 1 of/);
    await page.touchscreen.tap(edge.right[0] + 4, edge.right[1]);
    await expect(title).toHaveText(/Page 2 of/);
    await landed(page, 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});
