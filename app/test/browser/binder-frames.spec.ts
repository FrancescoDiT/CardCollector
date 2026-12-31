// A page of the binder, frame by frame: the clock of the page stands still, and goes on 16 ms for each picture (WU-35, step 7).
import sharp from "sharp";
import { expect, signedIn, test } from "./app.ts";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** How much of the picture is another one, from 0 to 1. */
async function changed(a: Buffer, b: Buffer) {
  const [one, other] = await Promise.all([a, b].map((picture) => sharp(picture).greyscale().raw().toBuffer()));
  let n = 0;
  for (let i = 0; i < one!.length; i++) if (Math.abs(one![i]! - other![i]!) > 24) n++;
  return n / one!.length;
}

test("a page that opens, closes, turns and is called back never jumps, and leaves nothing behind", async ({ page, app }) => {
  test.slow();
  await app.sql(`WITH mario AS (SELECT user_id FROM portfolio.app_user WHERE username = 'mario'), more AS (
      INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
      SELECT user_id, variant_id, 'en', 'NM' FROM mario, catalog.printing_variant v
       WHERE NOT EXISTS (SELECT FROM portfolio.holding h WHERE h.user_id = mario.user_id AND h.variant_id = v.variant_id) RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'purchase', current_date FROM more`);
  await signedIn(page.context(), app, "mario");
  await page.clock.install();
  await page.goto("/cards?view=binder");
  const binder = page.getByRole("region", { name: "Binder pages" });
  await expect(binder.getByRole("link").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  const { x, y, width, height } = (await binder.locator("[data-page='0']").locator("../..").boundingBox())!;
  const [left, right, middle] = [[x + 8, y + height / 2], [x + width - 8, y + height / 2], [x + width / 2, y + 40]] as [[number, number], [number, number], [number, number]];
  await page.mouse.move(...middle);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const look = { clip: { x: x - 20, y: y - 20, width: width + 40, height: Math.min(height + 40, 720 - y) }, animations: "allow" } as const;
  const steps: [string, () => Promise<unknown>, number][] = [
    ["opens", () => page.mouse.move(...right), 24],
    ["closes", () => page.mouse.move(...middle), 24],
    ["opens again", () => page.mouse.move(...right), 12],
    ["turns", () => page.mouse.click(...right), 26],
    ["is called back", () => page.mouse.click(...left), 60],
  ];
  const changes: { when: string; much: number }[] = [];
  let before = await page.screenshot(look);
  for (const [name, start, frames] of steps) {
    await start();
    for (let i = 1; i <= frames; i++) {
      await page.clock.runFor(16);
      const picture = await page.screenshot(look);
      changes.push({ when: `${name}, picture ${i}`, much: await changed(before, picture) });
      before = picture;
    }
  }
  // Two of the four pictures around change nearly as much. With only one of them, a page that is gone for one picture would hide its own return.
  const jumps = changes.filter(({ much }, i) => much > 0.02 + 1.5 * [i - 2, i - 1, i + 1, i + 2].map((at) => changes[at]?.much ?? 0).sort((a, b) => b - a)[1]!);
  expect(jumps).toEqual([]);
  await page.clock.runFor(1000);
  await expect(page.locator(".curl-strip")).toHaveCount(0);
  await expect(page.locator("[data-page][style]")).toHaveCount(0);
});
