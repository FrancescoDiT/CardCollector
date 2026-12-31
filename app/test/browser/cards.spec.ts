// The list of the owned cards: what stays in the address, the filters, the three views and the selection.
import type { BrowserContext, Page } from "@playwright/test";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

/** The page is seen a moment before React hears its buttons. The last one is in the block of the cards, which React takes over at the end. */
async function goTo(page: Page, address: string) {
  await page.goto(address);
  await page.waitForFunction(() => {
    const last = document.querySelector("main [aria-busy=true]") ? undefined : [...document.querySelectorAll("main button")].at(-1);
    return last !== undefined && Object.keys(last).some((key) => key.startsWith("__reactProps"));
  });
}
async function open(page: Page, app: App, address = "/cards?view=table") {
  await signedIn(page.context(), app, "mario");
  await goTo(page, address);
  await expect(page.getByRole("heading", { name: /Cards$|cards$/, level: 1 })).toBeVisible();
}
const summary = (page: Page) => page.getByRole("status").filter({ hasText: /cop(y|ies), / });
/** The names in the table, from the top. */
const names = (page: Page) => page.locator("tbody").getByRole("link");
const search = (page: Page) => page.getByRole("searchbox", { name: "Search by name or code" });
const message = (page: Page, text: string) => page.getByRole("region", { name: /^Messages/ }).getByRole("listitem").filter({ hasText: text });
const chip = (page: Page, name: string) => page.getByRole("button", { name: `Remove the filter ${name}` });

async function choose(page: Page, group: string, ...options: string[]) {
  await page.getByRole("button", { name: group, exact: true }).click();
  for (const option of options) await page.getByRole("dialog", { name: group }).getByRole("checkbox", { name: new RegExp(`^${option} \\d`) }).click();
  await page.keyboard.press("Escape");
}

/** Mario gets `rows` more kinds of copy, one copy each: every card in as many languages and conditions as it takes. */
const addMany = (app: App, rows: number) =>
  app.sql(
    `WITH more AS (
       INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
       SELECT user_id, variant_id, lang, condition FROM portfolio.app_user, unnest('{de,fr,es}'::text[]) lang, unnest('{NM,EX,GD}'::text[]) condition, catalog.printing_variant
        WHERE username = 'mario' ORDER BY lang, condition, variant_id LIMIT $1 RETURNING holding_id)
     INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', current_date FROM more`, [rows]);

// ---------- the filters ----------

test("a card is found by both names and by its code, with separators or without", async ({ page, app }) => {
  await open(page, app);
  await expect(summary(page)).toHaveText("19 copies, 10 different cards");
  for (const words of ["mago nero", "Dark Magician", "lob005", "LOB-005", "lob 005"]) {
    await search(page).fill(words);
    await expect(summary(page)).toHaveText("4 copies, 1 card");
    await expect(names(page)).toHaveText(["Dark Magician", "Dark Magician"]);
  }
  await search(page).fill("mew 199");
  await expect(names(page)).toHaveText(["Charizard ex"]);
});

test("filters of two kinds narrow the list, two values of one kind widen it, and quick choices are all counted", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "Language", "Italian");
  await expect(summary(page)).toHaveText("8 copies, 4 different cards");
  await choose(page, "Condition", "Mint", "Near Mint");
  await expect(summary(page)).toHaveText("8 copies, 4 different cards");
  await chip(page, "Near Mint").click();
  await expect(summary(page)).toHaveText("1 copy, 1 card");
  await page.keyboard.press("Enter"); // the keyboard is on what comes after the chip that went away
  await expect(summary(page)).toHaveText("19 copies, 10 different cards");
  await expect(search(page)).toBeFocused();
});

test("with a collection the totals count only its copies, and say how many there are in all", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "Collection", "Blue lands");
  await expect(summary(page)).toHaveText("2 copies, 1 cardOnly the copies in the chosen collections. You have 5 copies of these cards in all.");
  await expect(page.getByText("copy without a price is not counted")).toBeHidden();
  await chip(page, "Blue lands").click();
  await expect(page.getByText("1 copy without a price is not counted")).toBeVisible();
});

test("the space that was typed stays in the field, and so does what is typed while the list is read", async ({ page, app }) => {
  await open(page, app);
  await search(page).pressSequentially("dark ");
  await expect(summary(page)).toHaveText("4 copies, 1 card");
  await expect(page).toHaveURL("/cards?q=dark&view=table");
  await search(page).pressSequentially("mag");
  await expect(search(page)).toHaveValue("dark mag");
  await expect(page).toHaveURL("/cards?q=dark+mag&view=table");
  await expect(search(page)).toHaveValue("dark mag");
});

test("a filter whose collection was deleted opens without it, and says so", async ({ page, app }) => {
  const [{ id }] = (await app.sql<{ id: string }>("SELECT collection_id::text AS id FROM portfolio.collection WHERE name = 'Blue wanted'")) as [{ id: string }];
  await app.sql("INSERT INTO portfolio.saved_filter (user_id, name, criteria) SELECT user_id, 'Wanted in Italian', $1 FROM portfolio.app_user WHERE username = 'mario'", [{ collections: [id], languages: ["it"] }]);
  await app.sql("DELETE FROM portfolio.collection_item WHERE collection_id = $1", [id]);
  await app.sql("DELETE FROM portfolio.collection WHERE collection_id = $1", [id]);
  await open(page, app, `/cards?view=table&collection=${id}&lang=en`);
  await expect(message(page, "A collection of these filters was deleted. The list opens without it.")).toBeVisible();
  await expect(summary(page)).toHaveText("11 copies, 7 different cards");
  await expect(page).toHaveURL("/cards?lang=en&view=table");

  await goTo(page, "/cards?view=table");
  await page.getByRole("button", { name: /^Wanted in Italian/ }).click();
  await expect(message(page, "A collection of these filters was deleted")).toBeVisible();
  await expect(summary(page)).toHaveText("8 copies, 4 different cards");
  await expect(page.getByRole("button", { name: /^Wanted in Italian/ })).toHaveAttribute("aria-pressed", "true");
});

test("the filters work with the keyboard alone", async ({ page, app }) => {
  await open(page, app);
  const group = page.getByRole("button", { name: "Language", exact: true });
  await group.focus();
  await page.keyboard.press("Enter");
  const italian = page.getByRole("checkbox", { name: "Italian" });
  await expect(italian).toBeVisible();
  for (let i = 0; i < 4 && !(await italian.evaluate((box) => box === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(italian).toBeFocused();
  await page.keyboard.press("Space");
  await expect(summary(page)).toHaveText("8 copies, 4 different cards");
  await page.getByRole("button", { name: "Clear this filter" }).focus();
  await page.keyboard.press("Enter");
  await expect(summary(page)).toHaveText("19 copies, 10 different cards");
  await page.keyboard.press("Escape");
  await expect(group).toBeFocused();
});

// ---------- the saved filters ----------

test("filters are saved with a name of their own, renamed, replaced and deleted, and both changes can be undone", async ({ page, app }) => {
  await app.sql("INSERT INTO portfolio.saved_filter (user_id, name, criteria) SELECT user_id, 'italian, mint', $1 FROM portfolio.app_user WHERE username = 'mario'", [{ languages: ["fr"] }]);
  await open(page, app);
  await choose(page, "Language", "Italian");
  await choose(page, "Condition", "Mint");
  await page.getByRole("button", { name: "Save these filters" }).click();
  const name = page.getByRole("dialog").getByRole("textbox", { name: "Name" });
  await expect(name).toHaveValue("Italian, Mint 2");
  await name.fill("blue italian");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("This name is already used.");
  await name.fill("Best ones");
  await page.keyboard.press("Enter");
  const saved = page.getByRole("button", { name: /^Best ones/ });
  await expect(saved).toHaveAttribute("aria-pressed", "true");
  await expect(saved).toContainText("1 card");

  const menu = async (item: string) => {
    await page.getByRole("button", { name: /^Change or delete Best/ }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  await menu("Rename");
  await name.fill("Best Italian ones");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^Best Italian ones/ })).toBeVisible();

  await chip(page, "Mint").click();
  await expect(page.getByRole("button", { name: /^Best Italian ones/ })).toHaveAttribute("aria-pressed", "false");
  await menu("Replace with the filters in use");
  await expect(page.getByRole("button", { name: /^Best Italian ones/ })).toContainText("4 cards");
  await message(page, "Best Italian ones now has the filters in use").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: /^Best Italian ones/ })).toContainText("1 card");

  await menu("Delete");
  await expect(page.getByRole("button", { name: /^Best Italian ones/ })).toBeHidden();
  await message(page, "Best Italian ones deleted").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: /^Best Italian ones/ })).toBeVisible();
});

test("with fifty saved filters the button says why no other one can be saved", async ({ page, app }) => {
  await app.sql("INSERT INTO portfolio.saved_filter (user_id, name, criteria) SELECT user_id, 'Filter ' || n, $1 FROM portfolio.app_user, generate_series(1, 49) n WHERE username = 'mario'", [{ languages: ["en"] }]);
  await open(page, app, "/cards?view=table&lang=it");
  await page.getByRole("button", { name: "Save these filters" }).focus();
  await page.keyboard.press("Enter");
  await expect(message(page, "There are already 50 saved filters. Delete one first.")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

// ---------- the address ----------

/** How far down the page is, when it has stopped. */
const position = (page: Page) => page.evaluate(() => scrollY);

test("Back and a reload find the same cards, the open pages and the position", async ({ page, app }) => {
  await addMany(app, 300);
  await open(page, app, "/cards?view=grid&sort=name");
  await expect(summary(page)).toContainText("319 copies");
  const cards = page.locator("a[href^='/cards/']:not([href='/cards/add'])");
  await page.mouse.move(700, 500);
  for (let i = 0; i < 40 && (await cards.count()) < 200; i++) { await page.mouse.wheel(0, 1200); await page.waitForTimeout(60); }
  await expect(page).toHaveURL(/page=[4-6]/);
  const link = cards.nth(180);
  await link.scrollIntoViewIfNeeded();
  const [top, address] = [await position(page), await link.getAttribute("href")];
  expect(top).toBeGreaterThan(2000);

  await link.click();
  await expect(page).toHaveURL(new RegExp(`${address}$`));
  await app.sql("UPDATE portfolio.holding SET place_note = NULL"); // something else on that page
  await page.goBack();
  await expect(page).toHaveURL(/view=grid/);
  await expect.poll(async () => Math.abs((await position(page)) - top)).toBeLessThan(5);
  await expect(page.locator(`a[href='${address}']`).first()).toBeVisible();
  expect(Math.abs((await position(page)) - top)).toBeLessThan(5);

  await page.reload();
  await expect.poll(async () => Math.abs((await position(page)) - top)).toBeLessThan(5);
  await expect(page.locator(`a[href='${address}']`).first()).toBeVisible();
});

test("a filter typed just before a card is opened is there after Back, and in the link of the navigation", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("button", { name: "Price" }).click();
  await expect(names(page).first()).toHaveText("Dark Magician");
  await search(page).fill("charizard");
  await expect(names(page)).toHaveText(["Charizard ex", "Charizard ex"]);
  await names(page).first().click();
  await expect(page).toHaveURL(/\/cards\/\d+$/);
  await page.goBack();
  await expect(search(page)).toHaveValue("charizard");
  await expect(names(page)).toHaveText(["Charizard ex", "Charizard ex"]);

  // The search goes away with the press that leaves the page.
  await search(page).fill("pikachu");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await pages.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "History", level: 1 })).toBeVisible();
  await pages.getByRole("link", { name: "Cards" }).click();
  await expect(page).toHaveURL("/cards?q=pikachu&sort=price&view=table");
  await expect(search(page)).toHaveValue("pikachu");
  await expect(names(page)).toHaveText(["Pikachu", "Pikachu"]);

  // The game is the one chosen now, and not the one of then.
  await pages.getByRole("link", { name: "History" }).click();
  await page.getByRole("radio", { name: "Magic" }).click();
  await expect(page).toHaveURL("/history?game=magic");
  await pages.getByRole("link", { name: "Cards" }).click();
  await expect(page).toHaveURL("/cards?q=pikachu&sort=price&view=table&game=magic");
});

test("another game and Back start the list again from the address", async ({ page, app }) => {
  await open(page, app);
  await choose(page, "Language", "Italian");
  await expect(summary(page)).toHaveText("8 copies, 4 different cards");
  await page.getByRole("radio", { name: "Pokémon" }).click();
  await expect(page.getByRole("heading", { name: "Pokémon cards", level: 1 })).toBeVisible();
  await expect(summary(page)).toHaveText("3 copies, 2 different cards");
  await choose(page, "Condition", "Mint");
  await expect(summary(page)).toHaveText("1 copy, 1 card");
  await page.goBack();
  await expect(summary(page)).toHaveText("8 copies, 4 different cards");
  await expect(chip(page, "Italian")).toBeVisible();
  await expect(chip(page, "Mint")).toBeHidden();
});

test("a button that opens a page just after another page of the list has opened does open it", async ({ page, app }) => {
  await addMany(app, 200);
  await open(page, app, "/cards?view=table");
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => names(page).count()).toBeGreaterThan(110);
  await page.waitForTimeout(1000);
  await page.getByRole("radio", { name: "Magic" }).click();
  await expect(page).toHaveURL("/cards?view=table&game=magic");
  await expect(page.getByRole("heading", { name: "Magic cards", level: 1 })).toBeVisible();
});

// ---------- the views ----------

test("the grid and the table have the same cards in the same order, and the pockets have every copy", async ({ page, app }) => {
  await open(page, app, "/cards?view=table&sort=value");
  const hrefs = (links: ReturnType<typeof names>) => links.evaluateAll((all) => all.map((link) => link.getAttribute("href")));
  await expect(names(page)).toHaveCount(11);
  const table = await hrefs(names(page));
  await page.getByRole("radio", { name: "Grid" }).click();
  await expect(page.locator("table")).toBeHidden();
  const tiles = page.getByRole("main").locator("a[href^='/cards/']");
  await expect(tiles).toHaveCount(11);
  expect(await hrefs(tiles)).toEqual(table);

  await page.getByRole("radio", { name: "Binder" }).click();
  const pockets = page.getByRole("region", { name: "Binder pages" }).locator("[data-page]:not([inert])").getByRole("link");
  await expect(pockets).toHaveCount(10); // the two kinds of Dark Magician share one
  const copies = await pockets.evaluateAll((links) => links.map((link) => Number(/^(\d+) copies/.exec(link.querySelector("[aria-label$='in this pocket']")?.getAttribute("aria-label") ?? "")?.[1] ?? 1)));
  expect(copies.reduce((sum, n) => sum + n, 0)).toBe(19);
  await expect(page.getByRole("button", { name: "Select" })).toBeHidden();
});

test("after a click on the binder the arrows turn its pages, and with the keyboard they choose the view", async ({ page, app }) => {
  await addMany(app, 60);
  await open(page, app, "/cards");
  await page.getByRole("radio", { name: "Binder" }).click();
  await expect(page.locator("[data-pocket]").first()).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/page=3/);
  await page.getByRole("radio", { name: "Binder" }).press("ArrowLeft");
  await expect(page.locator("table")).toBeVisible();
});

test("long names leave the price and the value in sight, also beside the navigation", async ({ page, app }) => {
  await app.sql("UPDATE catalog.card SET name = repeat('Dragon ', 9)");
  await app.sql("UPDATE catalog.card_set SET name = repeat('Legend ', 9)");
  for (const width of [1100, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, app);
    expect(await page.locator("table").evaluate((table) => table.scrollWidth - table.parentElement!.clientWidth)).toBe(0);
  }
});

test("the head of a column gives the order, and a second press turns it around", async ({ page, app }) => {
  await open(page, app);
  const head = page.getByRole("columnheader", { name: "Name" });
  await head.getByRole("button").click();
  await expect(names(page).first()).toHaveText("Ampharos");
  await expect(head).toHaveAttribute("aria-sort", "ascending");
  await head.getByRole("button").click();
  await expect(names(page).first()).toHaveText("The Forgotten Challenger");
  await expect(head).toHaveAttribute("aria-sort", "descending");
  // What has no price is last in both directions.
  for (const _ of [1, 2]) {
    await page.getByRole("columnheader", { name: "Price" }).getByRole("button").click();
    await expect(names(page).last()).toHaveText("Pikachu");
    await expect(page.locator("tbody tr").last()).toContainText("No price");
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("the table is a short list, and the filters are in one sheet", async ({ page, app }) => {
    await open(page, app);
    await expect(page.locator("table")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("listitem").getByRole("link", { name: /Charizard ex/ })).toHaveCount(2);
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByText("Language", { exact: true }).click();
    await sheet.getByRole("checkbox", { name: "Italian" }).click();
    await expect(sheet.getByRole("button", { name: "Show 4 cards" })).toBeVisible();
    await accessible(page);
    await sheet.getByRole("button", { name: "Show 4 cards" }).click();
    await expect(sheet).toBeHidden();
    await expect(chip(page, "Italian")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("checkbox", { name: "Select Dark Magician" }).click();
    await expect(page.getByText("Free copies: 2 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Add to a collection" }).click();
    await expect(page.getByRole("button", { name: /^Blue favourites/ })).toBeVisible();
    await page.mouse.move(0, 0);
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

// ---------- the selection ----------

type Kept = { h: string; free: number; place: string | null; note: string | null };
const kept = (app: App) => app.sql<Kept>("SELECT holding_id::text AS h, (quantity - allocated)::int AS free, place_id::text AS place, place_note AS note FROM portfolio.holding ORDER BY 1");

test("only the free copies are put away, the bar says how many before, and the undo brings every place back", async ({ page, app }) => {
  const before = await kept(app);
  await open(page, app);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Select all (11)" }).click();
  await expect(page.getByText("11 selected")).toBeVisible();
  await expect(page.getByText("Free copies: 11 of 19")).toBeVisible();
  await page.getByRole("button", { name: "Put away" }).click();
  const places = page.getByRole("dialog");
  await expect(places).toContainText("Where 11 free copies go");
  await expect(places).toContainText("8 selected copies are in a collection and stay where the collection is.");
  await expect(places.getByRole("button", { name: /^Blue box/ })).toContainText("5 already here");
  await accessible(page);
  await places.getByRole("textbox", { name: "Exact spot, if you want" }).fill("Row 2");
  await places.getByRole("button", { name: /^Blue shelf/ }).click();
  await expect(message(page, "11 copies are now in Blue shelf")).toBeVisible();
  await expect(page.getByRole("button", { name: "Select", exact: true })).toBeFocused();
  const shelf = (await kept(app)).filter(({ note }) => note === "Row 2");
  expect(shelf.reduce((sum, { free }) => sum + free, 0)).toBe(11);
  await message(page, "11 copies are now in Blue shelf").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => kept(app)).toEqual(before);
});

test("the copies go in a new place in one step", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Island" }).click();
  await page.getByRole("button", { name: "Put away" }).click();
  await page.getByRole("button", { name: "New place" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("blue box");
  await page.getByRole("button", { name: "Create and put away" }).click();
  await expect(page.getByRole("dialog")).toContainText("This name is already used.");
  await page.getByRole("textbox", { name: "Name" }).fill("Drawer");
  await page.getByRole("radio", { name: "Display case" }).click();
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "Create and put away" }).click();
  await expect(message(page, "3 copies are now in Drawer")).toBeVisible();
  expect(await app.sql("SELECT kind, (SELECT sum(quantity - allocated)::int FROM portfolio.holding h WHERE h.place_id = p.place_id) AS free FROM portfolio.place p WHERE name = 'Drawer'")).toEqual([{ kind: "display", free: 3 }]);
});

test("a collection takes only its cards, one copy of each or all the free ones, and the undo brings them back", async ({ page, app }) => {
  const before = await kept(app);
  await open(page, app);
  const start = async (option: string) => {
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("button", { name: "Select all (11)" }).click();
    await page.getByRole("button", { name: "Add to a collection" }).click();
    await page.getByRole("radio", { name: option }).click();
  };
  await start("One of each");
  const lands = page.getByRole("button", { name: /^Blue lands/ });
  await expect(lands).toContainText("Adds 1 copy");
  await expect(lands).toContainText("9 cards stay out");
  await expect(lands).toContainText("Only Magic");
  await page.getByRole("radio", { name: "All free copies" }).click();
  await expect(lands).toContainText("Adds 3 copies");
  await accessible(page);
  await lands.click();
  await expect(message(page, "3 copies added to Blue lands")).toBeVisible();
  await expect(page.getByRole("button", { name: "Select", exact: true })).toBeFocused();
  await message(page, "3 copies added to Blue lands").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => kept(app)).toEqual(before);

  await start("One of each");
  await page.getByRole("button", { name: /^Blue favourites/ }).click();
  await expect(message(page, "8 copies added to Blue favourites")).toBeVisible();
});

test("the selection stays when the filters change, and says what they hide", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Island" }).click();
  await page.getByRole("checkbox", { name: "Select Ampharos" }).click();
  await search(page).fill("island");
  await expect(page.getByText("Free copies: 3 of 6 · 1 hidden by the filters")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear selection" })).toBeVisible(); // every card of the list is chosen
  await page.getByRole("radio", { name: "Grid" }).click();
  await expect(page.getByRole("checkbox", { name: "Select Island, English, 3 free" })).toBeChecked();
  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(page.getByText("Choose the cards to put away")).toBeVisible();
  await page.getByRole("button", { name: "Stop selecting" }).first().click();
  await expect(page.getByText("Choose the cards to put away")).toBeHidden();
});

test("with more than 500 rows a card of the last page and the first ones make 500, and the next press clears them", async ({ page, app }) => {
  await addMany(app, 560);
  await open(page, app, "/cards?view=table&sort=name&page=10");
  await expect(summary(page)).toContainText("579 copies");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(page.locator("tbody tr").last()).toContainText("Yveltal EX");
  const last = page.getByRole("checkbox").last();
  await last.click();
  await expect(page.getByText("1 selected")).toBeVisible();
  await page.getByRole("button", { name: "Select 500 of 571" }).click();
  await expect(page.getByText("500 selected · 500 is the most")).toBeVisible();
  await expect(page.getByText("Free copies: 501 of 508")).toBeVisible();
  await expect(last).toBeChecked();
  await expect(page.getByRole("checkbox").nth(-2)).toBeDisabled();

  await page.getByRole("button", { name: "Put away" }).click();
  await page.getByRole("button", { name: /^Blue shelf/ }).click();
  await expect(message(page, "copies are now in Blue shelf")).toBeVisible();
  await message(page, "copies are now in Blue shelf").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await app.sql<{ n: number }>("SELECT count(*)::int AS n FROM portfolio.holding JOIN portfolio.place USING (place_id) WHERE name = 'Blue shelf'"))[0]!.n).toBe(0);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Select 500 of 571" }).click();
  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(page.getByRole("button", { name: "Select 500 of 571" })).toBeVisible();
});

// ---------- nothing to show ----------

const signInEmpty = async (context: BrowserContext, app: App) => {
  await app.sql("INSERT INTO portfolio.app_user (username) VALUES ('empty')");
  await app.sql("INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT sha256('empty'::bytea), user_id, now() + interval '1 day' FROM portfolio.app_user WHERE username = 'empty'");
  await context.addCookies([{ name: "cardcollector-session", value: "empty", url: app.url }]);
};

test("no cards, no cards of a game and no result say different things, each with its way out", async ({ page, context, app }) => {
  await signInEmpty(context, app);
  await goTo(page, "/cards");
  await expect(page.getByText("You have no cards yet")).toBeVisible();
  await expect(search(page)).toBeHidden();
  await accessible(page);
  await page.getByRole("main").getByRole("link", { name: "Add cards" }).click();
  await expect(page).toHaveURL("/cards/add");

  await open(page, app, "/cards?view=table&q=nobody");
  await expect(page.getByText("No card found for nobody")).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Clear the search" }).last().click();
  await expect(summary(page)).toHaveText("19 copies, 10 different cards");

  await goTo(page, "/cards?view=table&lang=it&condition=MT,PL&game=pokemon&place=none&q=magician");
  await expect(page.getByText("No card matches these filters")).toBeVisible();
  await page.getByRole("button", { name: /^Clear all filters/ }).last().click();
  await expect(summary(page)).toHaveText("6 copies, 5 different cards");

  await goTo(page, "/cards?view=table&lang=it&condition=EX&game=pokemon");
  await page.getByRole("button", { name: "Remove language 1 card" }).click();
  await expect(names(page)).toHaveText(["Ampharos"]);

  await goTo(page, "/cards?view=table&q=island&game=pokemon");
  await page.getByRole("button", { name: "Show all games 1 card" }).click();
  await expect(names(page)).toHaveText(["Island"]);
  await expect(page).toHaveURL("/cards?q=island&view=table");
});
