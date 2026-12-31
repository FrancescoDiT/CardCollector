// The custom sets: the window that chooses the cards and their order, what a change does to the collections, and the undo.
import type { Page } from "@playwright/test";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

const LIST = "/sets/custom/70001"; // "Blue list" of mario: Ash Blossom, Dark Magician, Sephiroth, Mew ex. "Blue wanted" completes it and has the first one
const message = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const undo = (page: Page, text: string) => message(page, text).getByRole("button", { name: "Undo" }).click();
const heading = (page: Page, name: string) => page.getByRole("heading", { name, level: 1 });
const cardsOf = async (app: App, name: string) =>
  (await app.sql<{ id: string }>("SELECT printing_id AS id FROM portfolio.custom_set_card JOIN portfolio.custom_set USING (custom_set_id) WHERE name = $1 ORDER BY position", [name])).map(({ id }) => Number(id));
const inWanted = async (app: App) => (await app.sql<{ n: number }>("SELECT count(*)::int AS n FROM portfolio.collection_item WHERE collection_id = 60003"))[0]!.n;

const windowOf = (page: Page, name: "New custom set" | "Edit the set" = "Edit the set") => {
  const dialog = page.getByRole("dialog", { name, exact: true });
  const cells = dialog.locator("[data-card]");
  return {
    dialog,
    cells,
    name: dialog.getByLabel("Name", { exact: true }),
    search: dialog.getByRole("combobox"),
    results: dialog.getByRole("option"),
    order: () => cells.evaluateAll((all) => all.map((cell) => Number((cell as HTMLElement).dataset.card))),
    card: (id: number) => dialog.locator(`[data-card="${id}"] button`).first(),
    save: () => dialog.getByRole("button", { name: name === "Edit the set" ? "Save" : "Create the set" }).click(),
  };
};
async function edit(page: Page, address = LIST) {
  if (!page.url().endsWith(address)) await page.goto(address);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const window = windowOf(page);
  await expect(window.cells.first()).toBeVisible();
  return window;
}
/** A set of 60 cards, whose numbers go up. */
async function large(app: App) {
  const [made] = await app.sql<{ id: string }>("INSERT INTO portfolio.custom_set (user_id, name) SELECT user_id, 'Sixty' FROM portfolio.app_user WHERE username = 'mario' RETURNING custom_set_id AS id");
  await app.sql(
    `INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position)
     SELECT $1, printing_id, row_number() OVER (ORDER BY printing_id) FROM catalog.printing WHERE retired_on IS NULL ORDER BY printing_id LIMIT 60`, [made!.id]);
  return { address: `/sets/custom/${made!.id}`, cards: await cardsOf(app, "Sixty") };
}
const last = <One>([first, ...others]: One[]) => [...others, first];

test.beforeEach(({ app, context }) => signedIn(context, app, "mario"));

test("a set is made with the keyboard, and its undo goes back to the list", async ({ page, app }) => {
  await page.goto("/sets");
  await page.getByRole("button", { name: "New custom set" }).click();
  const { dialog, name, search, results, cells, save, order } = windowOf(page, "New custom set");
  await expect(name).toBeFocused();
  await accessible(page);
  await page.keyboard.type("blue LIST ");
  await expect(dialog.getByText("You already have a custom set with this name.")).toBeVisible();
  await name.fill("Dragons");
  await save();
  await expect(dialog.getByText("Choose at least one card.")).toBeVisible();
  await expect(search).toBeFocused();

  // Enter waits for the answer to these words, and the next word takes the place of them.
  await page.keyboard.type("dragon");
  await page.keyboard.press("Enter");
  await expect(cells).toHaveCount(1);
  // The other cards of "Legend of Blue Eyes White Dragon" are apart, and "Add all" leaves them there.
  await expect(dialog.getByText("4 more, with these words in the expansion, the rarity or the artist")).toBeVisible();
  await expect(results).toHaveCount(9);
  await dialog.getByRole("button", { name: "Add the other 4" }).click();
  await expect(cells).toHaveCount(5);
  await dialog.getByRole("button", { name: "Take all 5 out" }).click();
  await expect(dialog.getByText("No card yet")).toBeVisible();
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect(cells).toHaveCount(5);
  await search.fill("mew 199");
  await expect(results).toHaveCount(1);
  await results.first().dblclick(); // the second click does nothing
  await expect(cells).toHaveCount(6);
  await expect(search).toHaveValue("mew 199");
  await accessible(page);

  const chosen = await order();
  await save();
  await expect(heading(page, "Dragons Custom set")).toBeVisible();
  expect(await cardsOf(app, "Dragons")).toEqual(chosen);
  await undo(page, "\"Dragons\" is ready");
  await expect(page).toHaveURL(/\/sets$/);
  await expect(page.getByRole("link", { name: "Blue list" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dragons" })).toHaveCount(0);
});

test("the page counts every copy, says what the missing cards cost, and nobody finds the set of somebody else", async ({ page }) => {
  await page.goto("/sets");
  await expect(page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Blue list" }) })).toContainText("3 of 4");
  await expect(page.getByRole("link", { name: "Red list" })).toHaveCount(0);
  await page.getByRole("link", { name: "Blue list" }).click();
  await expect(heading(page, "Blue list Custom set")).toBeVisible();
  await expect(page.getByText("3 of 4 cards")).toBeVisible();
  await expect(page.getByText("1 missing card, cheapest version")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Blue wanted" }) })).toContainText("1 of 4");
  // Always of every game, also with one chosen.
  await page.goto(`${LIST}?game=magic&view=table&show=missing`);
  await expect(page.getByRole("row")).toHaveCount(2);
  await expect(page.getByRole("cell", { name: "MEW 151/165" })).toBeVisible();
  for (const id of ["70002", "999999", "x"]) {
    await page.goto(`/sets/custom/${id}`);
    await expect(page.getByRole("heading", { name: "This set does not exist" })).toBeVisible();
  }
});

test("a card goes from the first place to the last with the mouse, and two undos put it back", async ({ page, app }) => {
  const { address, cards } = await large(app);
  const { dialog, cells, order } = await edit(page, address);
  await expect(cells).toHaveCount(60);
  for (const turn of [1, 2]) {
    const { x, y, width, height } = (await cells.first().boundingBox())!;
    const list = (await dialog.getByRole("region", { name: "Cards of the set" }).boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 10, y + height / 2 + 10, { steps: 3 });
    await page.mouse.move(list.x + list.width - 40, list.y + list.height + 8, { steps: 5 }); // near the edge the list goes on by itself
    await expect.poll(async () => (await order()).at(-1), { timeout: 15_000 }).toBe(cards[turn - 1]);
    await expect(cells.last()).toBeInViewport();
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await dialog.getByRole("region", { name: "Cards of the set" }).locator("[data-card]").first().scrollIntoViewIfNeeded();
  }
  expect(await order()).toEqual(last(last(cards)));
  const back = dialog.getByRole("button", { name: "Undo" });
  await back.click();
  await back.click();
  expect(await order()).toEqual(cards);
  await expect(back).toHaveCount(0);

  // Out of the list, and with Escape, the card goes back and the window stays.
  const { x, y, width, height } = (await cells.first().boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 200, y + 100, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await order()).toEqual(cards);
  await expect(dialog).toBeVisible();
});

test("two quick undos move the cards from where they are, without a jump", async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { address, cards } = await large(app);
  const { dialog, card, order } = await edit(page, address);
  for (const id of cards.slice(0, 2)) {
    await card(id).focus();
    for (const key of ["Space", "End", "Space", "Home"]) await page.keyboard.press(key);
  }
  expect(await order()).toEqual(last(last(cards)));
  await expect(card(cards[2]!)).toBeInViewport();
  await page.waitForTimeout(600); // the glides and the scroll of the list end
  const undos = await dialog.getByRole("button", { name: "Undo" }).evaluate(async (button: HTMLElement) => {
    const cells = [...document.querySelectorAll<HTMLElement>("[data-card]")];
    const drawn = () => cells.map((cell) => cell.getBoundingClientRect());
    let box = cells[0]!.parentElement!;
    while (!/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement!;
    const view = box.getBoundingClientRect();
    const inView = ({ top, bottom }: DOMRect) => bottom > view.top && top < view.bottom;
    const furthest = (from: DOMRect[], to: DOMRect[]) => Math.max(...from.map(({ x, y }, n) => Math.hypot(x - to[n]!.x, y - to[n]!.y)));
    const places = () => cells.map(({ offsetLeft, offsetTop }) => new DOMRect(offsetLeft, offsetTop));
    const press = async () => {
      const [before, were] = [drawn(), places()];
      button.click();
      await new Promise((done) => setTimeout(done));
      // At its very start a glide is where the card was. What is out of view does not glide.
      const glides = cells.flatMap((cell) => cell.getAnimations());
      glides.forEach((glide) => { glide.pause(); glide.currentTime = 0; });
      const after = drawn();
      const seen = cells.flatMap((_, n) => (inView(before[n]!) || inView(after[n]!) ? [n] : []));
      const jump = furthest(seen.map((n) => before[n]!), seen.map((n) => after[n]!));
      glides.forEach((glide) => { glide.currentTime = 60; });
      return { jump, moved: furthest(were, places()), glides: glides.length };
    };
    return [await press(), await press()]; // the second one finds the cards halfway
  });
  for (const { jump, moved, glides } of undos) {
    expect(glides).toBeGreaterThan(5);
    expect(moved).toBeGreaterThan(50);
    expect(jump).toBeLessThan(2);
  }
  expect(await order()).toEqual(cards);
});

test("the keyboard moves a card and says where it is, and a finger that holds it does the same", async ({ page, app, browser }) => {
  const { address, cards } = await large(app);
  const { dialog, card, order, save, cells } = await edit(page, address);
  await card(cards[0]!).focus();
  await page.keyboard.press("Space");
  await expect(dialog.getByText(/in hand, place 1 of 60/)).toBeAttached();
  await page.keyboard.press("End");
  await expect(dialog.getByText("Place 60 of 60", { exact: true })).toBeAttached();
  await expect(card(cards[0]!)).toBeFocused();
  await expect(card(cards[0]!)).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(await order()).toEqual(cards);
  await page.keyboard.press("Space");
  await page.keyboard.press("End");
  await page.keyboard.press("Space");
  expect(await order()).toEqual(last(cards));
  await page.keyboard.press("Home");
  await page.keyboard.press("Delete");
  await expect(cells).toHaveCount(59);
  await expect(card(cards[2]!)).toBeFocused();
  await save();
  await expect(message(page, "\"Sixty\" saved")).toBeVisible();
  const saved = await cardsOf(app, "Sixty");
  expect(saved).toEqual(last(cards).slice(1));

  const phone = await browser.newContext({ baseURL: app.url, viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", locale: "en-GB" });
  await signedIn(phone, app, "mario");
  const small = await phone.newPage();
  await small.goto(address);
  await small.getByRole("button", { name: "Edit" }).tap();
  const there = windowOf(small);
  await expect(there.cells).toHaveCount(59);
  await expect(there.name).not.toBeFocused(); // the keyboard of the phone would cover the cards
  const box = (await there.cells.first().boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const finger = await phone.newCDPSession(small);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await touch("touchStart", at.x, at.y);
  await expect(there.cells.first()).toHaveAttribute("data-held");
  await touch("touchMove", at.x + 40, at.y + 20);
  await touch("touchMove", 330, 610);
  await expect.poll(async () => (await there.order()).at(-1), { timeout: 15_000 }).toBe(saved[0]);
  await touch("touchEnd");
  expect(await there.order()).toEqual(last(saved));
  await phone.close();
});

test("a card that leaves a set asks before its copies leave a collection, and the undo puts them back", async ({ page, app }) => {
  const before = await cardsOf(app, "Blue list");
  const { dialog, card, save, order } = await edit(page);
  await card(before[0]!).focus();
  await page.keyboard.press("Delete");
  await save();
  const question = page.getByRole("alertdialog", { name: "1 copy leaves \"Blue wanted\"" });
  await expect(question.getByText("Ash Blossom & Joyous Spring")).toBeVisible();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeVisible();
  expect(await order()).toEqual(before.slice(1));
  expect(await inWanted(app)).toBe(1);
  await save();
  await question.getByRole("button", { name: "Save and free 1 copy" }).click();
  await expect(message(page, "\"Blue list\" saved. 1 copy is back in the pool")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await cardsOf(app, "Blue list")).toEqual(before.slice(1));
  expect(await inWanted(app)).toBe(0);
  await undo(page, "back in the pool");
  await expect(page.getByText("3 of 4 cards")).toBeVisible();
  expect(await cardsOf(app, "Blue list")).toEqual(before);
  expect(await inWanted(app)).toBe(1);
});

test("only the last change of a set can be taken back, and the set has one message at a time", async ({ page, app, context }) => {
  const before = await cardsOf(app, "Blue list");
  const move = async (tab: Page) => {
    const { dialog, cells, save } = await edit(tab);
    await cells.first().locator("button").first().focus();
    await tab.keyboard.press("Space");
    await tab.keyboard.press("End");
    await tab.keyboard.press("Space");
    await save();
    await expect(dialog).toHaveCount(0);
  };
  await move(page);
  await move(page);
  await expect(message(page, "\"Blue list\" saved")).toHaveCount(1);
  const other = await context.newPage();
  await move(other);
  // The message of the first tab is of a change that is not the last one any more.
  await undo(page, "\"Blue list\" saved");
  await expect(message(page, "It cannot be undone alone")).toBeVisible();
  expect(await cardsOf(app, "Blue list")).toEqual(last(last(last(before))));
  await undo(other, "\"Blue list\" saved");
  await expect.poll(() => cardsOf(app, "Blue list")).toEqual(last(last(before)));
});

test("a window with changes asks before it closes", async ({ page, app }) => {
  const before = await cardsOf(app, "Blue list");
  const { dialog, card, order } = await edit(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await edit(page);
  await card(before[1]!).focus();
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  const question = page.getByRole("alertdialog", { name: "Close without saving?" });
  await question.getByRole("button", { name: "Keep editing" }).click();
  expect(await order()).toEqual(before.toSpliced(1, 1));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await question.getByRole("button", { name: "Close without saving" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(question).toHaveCount(0);
  expect(await cardsOf(app, "Blue list")).toEqual(before);
});

test("a save that ends while the window asks takes the question away too", async ({ page }) => {
  const { dialog, name, save } = await edit(page);
  await name.fill("Blue other");
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1500));
    await route.continue().catch(() => undefined);
  });
  await save();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog", { name: "Close without saving?" })).toBeVisible();
  await expect(message(page, "\"Blue other\" saved")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(dialog).toBeVisible(); // nothing over it
  await expect(name).toHaveValue("Blue other");
});

test("cards on their way to the set leave the next word alone, and are saved with it", async ({ page, app }) => {
  const { dialog, search, results, save } = await edit(page);
  await search.fill("dragon");
  await expect(results.first()).toBeVisible();
  await page.route(/catalogue\.cards/, async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue().catch(() => undefined); });
  await dialog.getByRole("button", { name: "Add all 5" }).click();
  await page.keyboard.type("mew");
  await save();
  await expect(search).toHaveValue("mew");
  await expect(message(page, "\"Blue list\" saved")).toBeVisible();
  expect(await cardsOf(app, "Blue list")).toHaveLength(9);
});

test("the window of the set keeps its changes when the collection behind it completes nothing any more", async ({ page, app }) => {
  const [made] = await app.sql<{ id: string }>("INSERT INTO portfolio.collection (user_id, name) SELECT user_id, 'Blue empty' FROM portfolio.app_user WHERE username = 'mario' RETURNING collection_id AS id");
  const before = await cardsOf(app, "Blue list");
  await page.goto(`/collections/${made!.id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Edit collection" });
  await form.getByRole("button", { name: /^Set to complete/ }).click();
  await page.getByRole("option", { name: /Blue list/ }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Edit the set" }).click();
  const { dialog, search, card, order, save } = windowOf(page);
  await expect(search).toBeFocused();
  await card(before[1]!).focus();
  await page.keyboard.press("Delete");
  await undo(page, "\"Blue empty\" now completes \"Blue list\"");
  await expect(page.locator("main").getByText("Goal: complete Blue list")).toHaveCount(0);
  await expect(dialog).toBeVisible();
  expect(await order()).toEqual(before.toSpliced(1, 1));
  await save();
  await expect(message(page, "\"Blue list\" saved")).toBeVisible();
  expect(await cardsOf(app, "Blue list")).toEqual(before.toSpliced(1, 1));
});

test("a set that is gone is not saved, and one that comes back completes the same collection", async ({ page, context }) => {
  const { name, save } = await edit(page);
  await name.fill("Blue again");
  const other = await context.newPage();
  await other.goto(LIST);
  await other.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(other).toHaveURL(/\/sets$/);
  await expect(other.getByRole("link", { name: "Blue list" })).toHaveCount(0);
  await save();
  await expect(message(page, "\"Blue list\" is no longer there, so the list was not saved")).toBeVisible();
  await expect(page.getByRole("heading", { name: "This set does not exist" })).toBeVisible();
  await undo(other, "\"Blue list\" deleted. The collection \"Blue wanted\" keeps its cards");
  await expect(other.getByRole("link", { name: "Blue list" })).toBeVisible();
  await page.goto(LIST);
  await expect(heading(page, "Blue list Custom set")).toBeVisible();
  await expect(page.getByRole("link", { name: "Blue wanted" })).toBeVisible();
});

test("a set starts from the form of a collection, which stays as it was and takes its name", async ({ page, app }) => {
  await page.goto("/collections");
  await page.getByRole("button", { name: "New collection" }).first().click();
  const form = page.getByRole("dialog", { name: "New collection" });
  await form.getByLabel("Description").fill("Three of them");
  await form.getByRole("button", { name: "Set to complete" }).click();
  await page.getByPlaceholder("Search by name or code").fill("Pikachus");
  await page.getByRole("button", { name: "New custom set \"Pikachus\"" }).click();
  const { dialog, name, search, results, cells, save } = windowOf(page, "New custom set");
  await expect(name).toHaveValue("Pikachus");
  await expect(search).toBeFocused();
  await page.keyboard.type("pikachu");
  await expect(results.first()).toBeVisible();
  await dialog.getByRole("button", { name: /^Add all/ }).click();
  await expect(cells.first()).toBeVisible();
  await save();
  await expect(dialog).toHaveCount(0);
  await expect(form.getByLabel("Description")).toHaveValue("Three of them");
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue("Pikachus");
  await undo(page, "\"Pikachus\" is ready");
  await expect(form.getByRole("button", { name: "Set to complete: None" })).toBeVisible();
  await expect(form).toBeVisible();

  // From the page of a set it is already chosen, and the button beside the progress opens the window of the set.
  await page.goto(LIST);
  await page.getByRole("button", { name: "Start a collection" }).click();
  await form.getByRole("button", { name: "Create collection" }).click();
  await expect(heading(page, "Blue list")).toBeVisible();
  await expect(page.getByText("0 of 4")).toBeVisible();
  await page.getByRole("button", { name: "Change the order" }).click();
  const order = windowOf(page);
  await expect(order.cells).toHaveCount(4);
  await order.dialog.getByRole("button", { name: "Sort" }).click();
  await page.getByRole("menuitem", { name: "By name" }).click();
  await order.save();
  await expect(message(page, "The 2 collections that complete it have the new list")).toBeVisible();
  expect(await inWanted(app)).toBe(1);
});

test("on a phone the cards and the search are two tabs", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/sets");
  await page.getByRole("button", { name: "New custom set" }).click();
  const { dialog, name, search, cells, results, save } = windowOf(page, "New custom set");
  await dialog.getByRole("button", { name: "Look for the cards" }).click();
  await expect(search).toBeFocused();
  await page.keyboard.type("sangan");
  await expect(results).toHaveCount(2);
  await results.first().click();
  await expect(dialog.getByRole("radio", { name: "Cards (1)" })).toBeVisible();
  await expect(cells.first()).toBeHidden();
  await accessible(page);
  await save(); // the name is in the other tab
  await expect(name).toBeFocused();
  await expect(dialog.getByText("Write a name.")).toBeVisible();
  await expect(cells).toHaveCount(1);
});
