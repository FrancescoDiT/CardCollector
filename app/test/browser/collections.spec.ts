// The collections: what a change does to the numbers, to the pages of the binder and to the undo, also when the server is slow.
import type { Page } from "@playwright/test";
import { expect, signedIn, test, type App } from "./app.ts";

const idOf = async (app: App, name: string) => (await app.sql<{ id: string }>("SELECT collection_id AS id FROM portfolio.collection WHERE name = $1", [name]))[0]!.id;
/** The copies of every kind of a collection, as `code:copies`, by code. */
const inside = async (app: App, name: string) =>
  (await app.sql<{ copies: string }>(
    `SELECT p.collector_number || ':' || i.quantity AS copies FROM portfolio.collection_item i JOIN portfolio.collection c USING (collection_id) JOIN portfolio.holding USING (holding_id)
       JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id) WHERE c.name = $1 ORDER BY 1`, [name])).map(({ copies }) => copies);
const message = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const undo = (page: Page, text: string) => message(page, text).getByRole("button", { name: "Undo" }).click();
const fact = (page: Page, name: string) => page.locator("dl > div").filter({ has: page.locator("dt", { hasText: new RegExp(`^${name}$`) }) }).locator("dd").first();
/** Every change waits this long before it reaches the app. */
const slow = (page: Page, wait: number) =>
  page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, wait));
    await route.continue().catch(() => {}); // the page can be closed by now
  });
async function open(page: Page, app: App, name: string, words = "") {
  await page.goto(`/collections/${await idOf(app, name)}${words}`);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
}

test.beforeEach(({ app, context }) => signedIn(context, app, "mario"));

test("the list and the page of a collection say the same numbers, and nobody finds the collection of somebody else", async ({ page, app }) => {
  await page.goto("/collections");
  const cover = page.getByRole("link", { name: /Blue lands/ });
  await expect(cover).toContainText("2 copies");
  await expect(page.getByRole("link", { name: /Red/ })).toHaveCount(0);
  await cover.click();
  await expect(page.getByRole("heading", { name: "Blue lands", level: 1 })).toBeVisible();
  await expect(fact(page, "Copies")).toHaveText("2");

  // It is not there: "forbidden" would say that somebody has it.
  for (const id of [await idOf(app, "Red lands"), "999999", "x"]) {
    await page.goto(`/collections/${id}`);
    await expect(page.getByRole("heading", { name: "This collection does not exist" })).toBeVisible();
  }
  await page.getByRole("link", { name: "Go to collections" }).click();
  await expect(page).toHaveURL(/\/collections$/);
});

test("a new collection opens, and its undo goes back to the list", async ({ page, app }) => {
  await page.goto("/collections");
  await page.getByRole("button", { name: "New collection" }).first().click();
  const form = page.getByRole("dialog", { name: "New collection" });
  await form.getByRole("button", { name: "Create collection" }).click();
  await expect(form.getByText("Write a name.")).toBeVisible();
  await form.getByLabel("Name", { exact: true }).fill("blue LANDS");
  await form.getByRole("button", { name: "Create collection" }).click();
  await expect(form.getByText("You already have a collection with this name.")).toBeVisible();
  await form.getByLabel("Name", { exact: true }).fill("Dragons");
  await form.getByRole("button", { name: "Create collection" }).click();
  await expect(page.getByRole("heading", { name: "Dragons", level: 1 })).toBeVisible();
  await expect(page.getByText("This collection is empty")).toBeVisible();
  await undo(page, "\"Dragons\" is ready");
  await expect(page).toHaveURL(/\/collections$/);
  await expect(page.getByRole("link", { name: /Blue lands/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Dragons/ })).toHaveCount(0);
  expect(await app.sql("SELECT FROM portfolio.collection WHERE name = 'Dragons'")).toEqual([]);
});

test("free copies are chosen and added once, also with a double click, and the undo takes them out again", async ({ page, app }) => {
  await slow(page, 300);
  await open(page, app, "Blue lands");
  await page.getByRole("button", { name: "Add from the pool" }).first().click();
  const panel = page.getByRole("dialog", { name: "Add from the pool" });
  const more = panel.getByRole("button", { name: /One copy more of/ });
  await expect(panel.getByText("3 free")).toBeVisible();
  await more.click();
  await more.click();
  await expect(panel.getByText("1 free")).toBeVisible();
  await expect(panel.getByText("2 copies chosen")).toBeVisible();

  // Closing is not adding. The choice waits.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(message(page, "2 copies chosen and not added")).toBeVisible();
  expect(await inside(app, "Blue lands")).toEqual(["300:2"]);
  await page.getByRole("button", { name: "Add from the pool" }).first().click();
  await panel.getByRole("button", { name: "Add 2 copies" }).dblclick();
  await expect(message(page, "2 copies added to \"Blue lands\"")).toHaveCount(1);
  await expect(panel).toBeHidden();
  await expect(fact(page, "Copies")).toHaveText("4");
  expect(await inside(app, "Blue lands")).toEqual(["300:4"]);
  await undo(page, "2 copies added");
  await expect(fact(page, "Copies")).toHaveText("2");
  expect(await inside(app, "Blue lands")).toEqual(["300:2"]);
});

test("the last free copy goes to one of two windows, and the other one reads why", async ({ page, app, context }) => {
  await app.sql("UPDATE portfolio.collection_item SET quantity = 4 WHERE collection_id = $1", [await idOf(app, "Blue lands")]);
  const second = await context.newPage();
  for (const window of [page, second]) {
    await open(window, app, "Blue lands");
    await window.getByRole("button", { name: "Add from the pool" }).first().click();
    await window.getByRole("dialog").getByRole("button", { name: /One copy more of/ }).click();
  }
  await page.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(message(page, "1 copy added")).toBeVisible();
  await second.getByRole("button", { name: "Add 1 copy" }).click();
  await expect(second.locator("[data-sonner-toast][data-type=error]")).toBeVisible();
  expect(await inside(app, "Blue lands")).toEqual(["300:5"]);
});

test("four quick presses on the minus say 3, 2, 1 and 0 at once, and one message can bring the last one back", async ({ page, app }) => {
  await app.sql("UPDATE portfolio.collection_item SET quantity = 4 WHERE collection_id = $1", [await idOf(app, "Blue lands")]);
  await slow(page, 700);
  await open(page, app, "Blue lands", "?view=table");
  const counter = page.getByRole("group", { name: /Copies of/ });
  await expect(counter).toHaveText("4");
  for (const left of ["3", "2", "1", "0"]) {
    await counter.getByRole("button", { name: /less/ }).click();
    await expect(counter).toHaveText(left, { timeout: 400 }); // before the server knows it
  }
  await expect(message(page, "back in the pool")).toHaveCount(1);
  await expect(page.getByText("This collection is empty")).toBeVisible();
  expect(await inside(app, "Blue lands")).toEqual([]);
  await undo(page, "back in the pool");
  await expect(counter).toHaveText("1");
  await expect.poll(() => inside(app, "Blue lands")).toEqual(["300:1"]);
});

test("when the answer of a press is lost the number is read again, and the next press takes one more", async ({ page, app }) => {
  await app.sql("UPDATE portfolio.collection_item SET quantity = 4 WHERE collection_id = $1", [await idOf(app, "Blue lands")]);
  await open(page, app, "Blue lands", "?view=table");
  const counter = page.getByRole("group", { name: /Copies of/ });
  app.line.cut("before");
  await counter.getByRole("button", { name: /less/ }).click();
  await expect(page.locator("[data-sonner-toast][data-type=error]")).toBeVisible();
  app.line.mend();
  await expect(counter).toHaveText("3");
  expect(await inside(app, "Blue lands")).toEqual(["300:3"]);
  await counter.getByRole("button", { name: /less/ }).click();
  await expect(counter).toHaveText("2");
  await expect.poll(() => inside(app, "Blue lands")).toEqual(["300:2"]);
});

test("a card that is moved stays in its new pocket, and the order of arrival comes back with its undo", async ({ page, app }) => {
  await open(page, app, "Blue favourites");
  const binder = page.getByRole("region", { name: "Binder pages" });
  const pocket = (n: number) => binder.locator("[data-pocket]").nth(n);
  await expect(binder.getByRole("link")).toHaveCount(3);
  const names = await binder.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  const reset = page.getByRole("button", { name: "Back to the order of arrival" });
  await expect(reset).toHaveCount(0);

  const middle = async (n: number) => {
    const { x, y, width, height } = (await pocket(n).boundingBox())!;
    return [x + width / 2, y + height / 2] as const;
  };
  await page.mouse.move(...(await middle(0)));
  await page.mouse.down();
  await page.mouse.move(...(await middle(1)), { steps: 5 });
  await page.mouse.move(...(await middle(4)), { steps: 8 });
  await page.mouse.up();
  await expect(message(page, "is now on page 1, pocket 5")).toBeVisible();
  await expect(pocket(4).getByRole("link")).toHaveAttribute("href", names[0]!);
  await expect(reset).toBeVisible(); // without a reload

  // With the keys, on a pocket that has a card: the two change places.
  await pocket(1).getByRole("link").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(message(page, "swapped places")).toBeVisible();
  await page.reload();
  await expect(pocket(1).getByRole("link")).toHaveAttribute("href", names[2]!);
  await expect(pocket(2).getByRole("link")).toHaveAttribute("href", names[1]!);
  await expect(pocket(4).getByRole("link")).toHaveAttribute("href", names[0]!);

  await reset.click();
  await expect(pocket(0).getByRole("link")).toHaveAttribute("href", names[0]!);
  await expect(reset).toHaveCount(0);
  await undo(page, "in the order they came in");
  await expect(pocket(4).getByRole("link")).toHaveAttribute("href", names[0]!);
  await expect(reset).toBeVisible();
});

test.describe("in a binder of 23 pages, of which one answer has eight", () => {
  const [FAR, LAST] = [22 * 9 + 4, 23];
  const pocket = (page: Page, n: number) => page.locator(`[data-page]:not([inert]) [data-pocket="${n}"]`);
  const middle = async (page: Page, n: number) => {
    const { x, y, width, height } = (await pocket(page, n).boundingBox())!;
    return [x + width / 2, y + height / 2] as const;
  };
  /** The binder on its last page, with one card there and the others on the first page. Answers with the card. */
  const onLastPage = async (page: Page, app: App) => {
    await app.sql(`UPDATE portfolio.binder_pocket b SET page = ${LAST}, pocket = 5 FROM portfolio.collection c
      WHERE c.collection_id = b.collection_id AND c.name = 'Blue favourites' AND (b.page, b.pocket) = (SELECT page, pocket FROM portfolio.binder_pocket WHERE collection_id = c.collection_id ORDER BY 1 DESC, 2 DESC LIMIT 1)`);
    await open(page, app, "Blue favourites", `?page=${LAST}`);
    return (await pocket(page, FAR).getByRole("link").getAttribute("href"))!;
  };

  test("a card carried by mouse to the first page stays there, also when it is put down while the page still turns", async ({ page, app }) => {
    const card = await onLastPage(page, app);
    await pocket(page, FAR).evaluate((place) => place.scrollIntoView({ block: "center" }));
    const { x } = (await page.locator("[data-binder]").boundingBox())!;
    const [from, y] = await middle(page, FAR);
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(x + 200, y, { steps: 5 });
    await page.mouse.move(x + 6, y, { steps: 5 });
    await expect(pocket(page, 4)).toBeVisible({ timeout: 25_000 });
    await page.mouse.move(...(await middle(page, 4)), { steps: 3 });
    await page.mouse.up();
    await expect(message(page, "is now on page 1, pocket 5")).toBeVisible();
    await expect(pocket(page, 4).getByRole("link")).toHaveAttribute("href", card);
    await page.reload();
    await expect(pocket(page, 4).getByRole("link")).toHaveAttribute("href", card);
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
    test("a finger that moves at once scrolls, and one that has waited carries the card", async ({ page, app, context }) => {
      const card = await onLastPage(page, app);
      const cdp = await context.newCDPSession(page);
      const finger = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      await pocket(page, FAR).scrollIntoViewIfNeeded();
      const from = await page.evaluate(() => scrollY);
      const [x, y] = await middle(page, FAR);
      await finger("touchStart", x, y);
      for (let i = 1; i <= 6; i++) await finger("touchMove", x, y + i * 20);
      await finger("touchEnd");
      await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(from);
      await expect(pocket(page, FAR).getByRole("link")).toHaveAttribute("href", card);

      await pocket(page, FAR).scrollIntoViewIfNeeded();
      await page.waitForTimeout(500); // the scroll of the finger has ended
      const [startX, startY] = await middle(page, FAR);
      await finger("touchStart", startX, startY);
      await page.waitForTimeout(450);
      for (let i = 1; i <= 4; i++) await finger("touchMove", startX - i * 15, startY);
      await finger("touchMove", 20, startY);
      await expect(pocket(page, FAR - 27)).toBeVisible({ timeout: 10_000 }); // three pages back
      await finger("touchMove", startX, startY);
      await finger("touchEnd");
      await expect(message(page, "is now on page")).toBeVisible();
      await expect(page).not.toHaveURL(new RegExp(`page=${LAST}`));
      await page.reload();
      await expect(page.locator(`[data-page]:not([inert]) [data-pocket] a[href="${card}"]`)).toBeVisible();
    });
  });
});

test("the place of a missing card takes one copy, also with two presses", async ({ page, app }) => {
  await slow(page, 300);
  await open(page, app, "Blue wanted");
  await expect(page.getByText("1 of 4")).toBeVisible();
  const place = page.getByRole("button", { name: /Blue-Eyes|Dark Magician/ }).filter({ hasText: "You have a free copy" });
  await place.first().dblclick();
  await expect(message(page, "is in its place")).toHaveCount(1);
  await expect(page.getByText("2 of 4")).toBeVisible();
  const [one, two] = await inside(app, "Blue wanted");
  expect([one, two].every((copies) => copies!.endsWith(":1"))).toBe(true);
  await undo(page, "is in its place");
  await expect(page.getByText("1 of 4")).toBeVisible();
  expect(await inside(app, "Blue wanted")).toHaveLength(1);
});

test("a set to complete asks before the other copies leave, and the undo gives everything back", async ({ page, app }) => {
  const before = await inside(app, "Blue favourites");
  await open(page, app, "Blue favourites");
  await page.getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit collection" });
  await form.getByRole("combobox").or(form.getByRole("button", { name: /Set to complete|None/ })).first().click();
  await page.getByRole("option", { name: /Blue list/ }).click();
  await form.getByRole("button", { name: "Save" }).click();
  const question = page.getByRole("dialog", { name: "1 copy leaves the collection" }).or(page.getByRole("alertdialog", { name: "1 copy leaves the collection" }));
  await expect(question).toContainText("H01");
  expect(await inside(app, "Blue favourites")).toEqual(before);
  await question.getByRole("button", { name: "Save and free 1 copy" }).click();
  await expect(page.getByRole("heading", { name: "Goal: complete Blue list" })).toBeVisible();
  await expect(page.getByText("2 of 4")).toBeVisible();
  await undo(page, "now completes");
  await expect(page.getByRole("heading", { name: /Goal/ })).toHaveCount(0);
  await expect(fact(page, "Copies")).toHaveText("3");
  expect(await inside(app, "Blue favourites")).toEqual(before);
});

test("a collection that is deleted leaves its copies to the person", async ({ page, app }) => {
  const owned = () => app.sql("SELECT sum(quantity)::int AS owned, sum(allocated)::int AS assigned FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = 'mario'");
  const [before] = (await owned()) as unknown as { owned: number; assigned: number }[];
  await open(page, app, "Blue lands");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("2 copies go back to the pool.")).toBeVisible();
  await page.getByRole("button", { name: "Delete collection" }).click();
  await expect(page).toHaveURL(/\/collections$/);
  await expect(message(page, "2 copies back in the pool")).toBeVisible();
  await expect(page.getByRole("link", { name: /Blue favourites/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Blue lands/ })).toHaveCount(0);
  expect(await owned()).toEqual([{ owned: before!.owned, assigned: before!.assigned - 2 }]);
});
