import type { Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { findVersion } from "../database/catalogue.ts";
import { accessible, expect, signedIn, test, type App } from "./app.ts";

/** Opens the page of a card by its code, as mario. */
async function open(page: Page, app: App, code: string, words?: string) {
  await signedIn(page.context(), app, "mario");
  const { text, values } = findVersion(code, words);
  const [card] = await app.sql<{ printingId: string }>(text, values);
  await page.goto(`/cards/${card!.printingId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return card!;
}
const copies = (page: Page) => page.getByRole("region", { name: "Your copies" });
/** One kind of copy, by its condition. */
const kind = (page: Page, condition: string) => copies(page).locator("ul > li").filter({ hasText: condition });
const count = (page: Page, condition: string) => kind(page, condition).locator("dd").first();
const message = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text });

const picture = (color: string) => sharp({ create: { width: 90, height: 120, channels: 3, background: color } }).png().toBuffer();
const file = (name: string, buffer: Buffer) => ({ name, mimeType: name.endsWith(".png") ? "image/png" : "image/jpeg", buffer });
const photos = (page: Page, condition: string) => kind(page, condition).getByRole("button", { name: /^Open photo/ });
const choose = (page: Page, condition: string, files: ReturnType<typeof file>[]) => kind(page, condition).locator("input[multiple]").setInputFiles(files);
/** The ones of the database have nothing on the disk. */
const withoutPhotos = (app: App) => app.sql("DELETE FROM portfolio.holding_photo");

test("the version on the screen is in the address, and the way back leads to the list as it was", async ({ page, app }) => {
  await signedIn(page.context(), app, "mario");
  await page.goto("/cards?q=magician");
  await page.getByRole("main").locator("a[href^='/cards/3']").first().click();
  await expect(page.getByRole("heading", { name: "Dark Magician", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "All cards" })).toHaveAttribute("href", "/cards?q=magician");
  const unlimited = page.getByRole("radio", { name: /^Unlimited/ });
  await expect(unlimited).not.toBeChecked();
  await unlimited.click();
  await expect(page).toHaveURL(/\?variant=\d+$/);
  await page.reload();
  await expect(unlimited).toBeChecked();
  await expect(page.getByText("You have no copy of this version.")).toBeVisible();
});

test("a card that is not in the catalogue says so, with a way back", async ({ page, app }) => {
  await signedIn(page.context(), app, "mario");
  for (const address of ["/cards/999999", "/cards/abc"]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { name: "This card is not in the catalogue" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "All cards" })).toBeVisible();
  }
});

test("one day of prices is a price and its date, and the chart has a table", async ({ page, app }) => {
  await open(page, app, "LOB-005");
  await page.getByRole("button", { name: "Show as table" }).click();
  await expect(page.getByRole("region", { name: /^Day, Price/ }).getByRole("row").nth(3)).toContainText("€");
  await app.sql("DELETE FROM market.price_history WHERE captured_on < current_date");
  await page.reload();
  await expect(page.getByText(/^Prices are saved from .+ The chart appears from the second day\.$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Show as table" })).toBeHidden();
});

test("a card without copies and without a price has every block, and nothing is zero", async ({ page, app }) => {
  await app.sql("DELETE FROM market.price_current WHERE variant_id = ANY (SELECT variant_id FROM catalog.printing_variant WHERE printing_id = (SELECT printing_id FROM catalog.printing WHERE collector_number = 'MRD-127'))");
  const { printingId } = await open(page, app, "MRD-127", "unlimited");
  await expect(page.getByText("You do not have this card")).toBeVisible();
  await expect(page.getByText("No price").first()).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("€0");
  await expect(page.getByText("No movement yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add this card" })).toHaveAttribute("href", `/cards/add?card=${printingId}`);
});

test("the other versions of a card lead to their pages, and can be read also without a picture and without a copy", async ({ page, app }) => {
  await open(page, app, "fin 300");
  const others = page.locator("section").filter({ has: page.getByRole("heading", { name: "Other versions of this card" }) }).getByRole("listitem");
  await others.last().scrollIntoViewIfNeeded();
  await expect(others).toHaveCount(2);
  await expect(others.locator(".bone")).toHaveCount(0); // the drawn fronts
  await accessible(page);
  const address = (await others.first().getByRole("link").getAttribute("href"))!;
  await others.first().getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`${address}$`));
  await expect(page.getByText("You do not have this card")).toBeVisible();
});

test("copies come in and go out, but not from a collection", async ({ page, app }) => {
  await open(page, app, "LOB-005");
  const row = kind(page, "Near Mint");
  const [less, more] = [row.getByRole("button", { name: "Remove copies" }), row.getByRole("button", { name: "Add 1 copy", exact: true })];
  await more.click();
  await more.click();
  await expect(count(page, "Near Mint")).toContainText("5");
  await expect(message(page, "1 copy added")).toHaveCount(2); // the second one covers the first
  await message(page, "1 copy added").first().getByRole("button", { name: "Undo" }).click();
  await expect(count(page, "Near Mint")).toContainText("4");
  await expect(page.getByRole("region", { name: "Movements" }).getByRole("row")).toHaveCount(6); // with the one of the names

  // Three are free, and all of them go in the collection.
  const put = row.getByRole("button", { name: "Add 1 more copy to Blue favourites" });
  for (let i = 0; i < 3; i++) await put.click();
  await expect(put).toHaveAttribute("aria-disabled", "true");
  await put.click({ force: true });
  await expect(row.getByText("No free copy.")).toBeVisible();
  await expect(less).toHaveAttribute("aria-disabled", "true");
  await less.click({ force: true });
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(() => app.sql("SELECT i.quantity FROM portfolio.collection_item i JOIN portfolio.collection c USING (collection_id) JOIN portfolio.holding h USING (holding_id) WHERE c.name = 'Blue favourites' AND h.quantity = 4")).toEqual([{ quantity: 4 }]);

  // The last one goes out with a message, and the keyboard stays there.
  const out = row.getByRole("button", { name: "Take 1 copy out of Blue favourites" });
  for (let i = 0; i < 4; i++) await out.click();
  await expect(out).toBeHidden();
  await expect(row.getByRole("group", { name: "In collections" })).toBeFocused();
  await expect(message(page, "free again: Blue favourites")).toBeVisible();
  await row.getByRole("button", { name: "Add to a collection" }).click();
  await page.getByRole("menuitem", { name: "Blue favourites" }).click();
  await expect(out).toBeVisible();
});

test("a movement whose copies are in a collection stays and says why", async ({ page, app }) => {
  await open(page, app, "AQ H01");
  await page.getByRole("button", { name: /^Cancel this movement: \+1 Ampharos/ }).click();
  await expect(page.getByRole("region", { name: "Movements" }).getByRole("alert")).toContainText('1 of these copies is in "Blue favourites" now. Take it out first.');
});

test("a place is seen at once, its note is saved when the field is left, and a new one is made in the list", async ({ page, app }) => {
  await open(page, app, "LOB-005");
  const button = kind(page, "Near Mint").getByRole("button", { name: /^Where the free ones are/ });
  const place = () => app.sql("SELECT p.name, h.place_note AS note FROM portfolio.holding h LEFT JOIN portfolio.place p USING (place_id) WHERE h.quantity = 3 AND h.user_id = (SELECT user_id FROM portfolio.app_user WHERE username = 'mario')");
  await expect(button).toHaveText("Blue box, row 1");
  await button.click();
  const [changes, note] = [app.line.changes(), page.getByLabel("Exact spot")];
  await note.pressSequentially("row 20");
  await expect(note).toHaveValue(/row 20/);
  expect(app.line.changes()).toBe(changes);
  await note.fill("row 2");
  await page.keyboard.press("Escape");
  await expect(button).toHaveText("Blue box, row 2");
  await expect(button).toBeFocused();
  await expect.poll(place).toEqual([{ name: "Blue box", note: "row 2" }]);

  await button.click();
  await page.getByRole("button", { name: "New place" }).click();
  await page.getByLabel("Name", { exact: true }).fill("blue BOX");
  await page.mouse.click(5, 5); // what was typed is not lost
  await page.getByRole("button", { name: "Add place" }).click();
  await expect(page.getByText("This name is already used.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Drawer");
  await page.getByRole("button", { name: "Add place" }).click();
  await expect(button).toHaveText("Drawer");
  await expect.poll(place).toEqual([{ name: "Drawer", note: null }]);
});

test("every photo has its own answer, and a lost one can be sent again without saving it twice", async ({ page, app }) => {
  await withoutPhotos(app);
  await open(page, app, "LOB-005");
  const row = kind(page, "Near Mint");
  const saved = () => app.sql("SELECT count(*)::int AS n FROM portfolio.holding_photo");
  await choose(page, "Near Mint", [file("one.png", await picture("#264")), file("words.jpg", Buffer.from("not a picture")), file("huge.jpg", randomBytes(11 * 1024 * 1024)), file("two.png", await picture("#642"))]);
  await expect(photos(page, "Near Mint")).toHaveCount(2);
  await expect(row.getByRole("alert")).toHaveText(["words.jpg: The app cannot open this file as a picture.", /^huge\.jpg: The file is too large\./]);
  for (const name of ["words.jpg", "huge.jpg"]) await row.getByRole("button", { name: `Leave out ${name}` }).click();
  await expect(row.getByRole("alert")).toHaveCount(0);

  app.line.cut("before");
  await choose(page, "Near Mint", [file("three.png", await picture("#426"))]);
  await expect(row.getByRole("alert")).toContainText("three.png: ");
  await expect.poll(saved).toEqual([{ n: 3 }]);
  app.line.mend();
  await row.getByRole("button", { name: "Try again" }).click();
  await expect(row.getByRole("alert")).toHaveCount(0);
  await expect(photos(page, "Near Mint")).toHaveCount(3);
  expect(await saved()).toEqual([{ n: 3 }]);

  await choose(page, "Near Mint", await Promise.all([4, 5, 6].map(async (n) => file(`${n}.png`, await picture(`#${n}${n}8`)))));
  await expect(photos(page, "Near Mint")).toHaveCount(6);
  await expect(row.getByRole("button", { name: "Add photos" })).toHaveAttribute("aria-disabled", "true");
});

test("a photo from a phone stands upright", async ({ page, app }) => {
  await withoutPhotos(app);
  await open(page, app, "LOB-005");
  // Lying on its side in the file, with the note that says how to turn it: 60 wide and 120 tall for who looks at it.
  const lying = await sharp({ create: { width: 120, height: 60, channels: 3, background: "#264" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  await choose(page, "Near Mint", [file("phone.jpg", lying)]);
  await photos(page, "Near Mint").click();
  const large = page.getByRole("dialog").getByRole("img", { name: "Your photo of Dark Magician" });
  await expect.poll(() => large.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([60, 120]);
});

test("the photos of two copies are shown with their language and condition, and a deleted one comes back", async ({ page, app }) => {
  await withoutPhotos(app);
  await open(page, app, "LOB-005");
  await expect(page.getByRole("radio", { name: "Your photos" })).toBeHidden();
  await choose(page, "Near Mint", [file("one.png", await picture("#264"))]);
  await expect(photos(page, "Near Mint")).toHaveCount(1);
  await choose(page, "Excellent", [file("two.png", await picture("#642"))]);
  await expect(photos(page, "Excellent")).toHaveCount(1);

  await page.getByRole("radio", { name: "Your photos" }).click();
  const caption = page.getByRole("figure").locator("figcaption");
  const seen = [await caption.innerText()];
  await page.getByRole("button", { name: "Next photo" }).click();
  await expect(caption).not.toHaveText(seen[0]!);
  seen.push(await caption.innerText());
  expect(seen.map((words) => words.toLowerCase().replace(/ · .*/, "")).sort()).toEqual(["en excellent", "it near mint"]);

  await photos(page, "Near Mint").click();
  await page.getByRole("button", { name: "Delete photo" }).click();
  await expect(photos(page, "Near Mint")).toHaveCount(0);
  await expect(kind(page, "Near Mint").getByRole("group", { name: "Photos" })).toBeFocused();
  await message(page, "Photo deleted").getByRole("button", { name: "Undo" }).click();
  await expect(photos(page, "Near Mint")).toHaveCount(1);
});

test("after the last copy its photos are still there, and can be deleted", async ({ page, app }) => {
  await withoutPhotos(app);
  await open(page, app, "LOB-005");
  await choose(page, "Excellent", [file("one.png", await picture("#264"))]);
  await expect(photos(page, "Excellent")).toHaveCount(1);
  await kind(page, "Excellent").getByRole("button", { name: "Remove copies" }).click();
  await page.getByRole("button", { name: "Remove 1 copy" }).click();
  const past = copies(page).locator("section").filter({ hasText: "Photos of copies that you no longer have" });
  await expect(past).toContainText("Excellent");
  await expect(past.locator("input")).toHaveCount(0);
  await expect(copies(page)).toBeFocused();
  await past.getByRole("button", { name: "Open photo 1 of 1" }).click();
  await page.getByRole("button", { name: "Delete photo" }).click();
  await expect(past).toBeHidden();
  await expect(copies(page)).toBeFocused();
});
