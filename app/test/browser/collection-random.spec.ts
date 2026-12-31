// The page of a collection used at random. A number gives always the same actions, so a run that fails can be seen again (WU-35, step 8).
import type { Page } from "@playwright/test";
import { expect, signedIn, test } from "./app.ts";

/** Numbers from 0 to 1, always the same ones for the same start (mulberry32). */
function dice(start: number) {
  let state = start;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

const pockets = (page: Page) => page.locator("[data-page]:not([inert]) [data-pocket]");
/** What is in the open pages: the card, or the place, of every pocket. */
const inside = (page: Page) => pockets(page).evaluateAll((all) => all.map((one) => `${one.getAttribute("data-pocket")} ${one.querySelector("a, button, [role=img]")?.getAttribute("aria-label") ?? one.querySelector("a")?.getAttribute("title") ?? ""} ${one.querySelector("[role=img][class*=rounded-full]")?.textContent ?? ""}`));

// One for a collection that is arranged by hand, and one for a set to complete. Others find nothing more today, and would take the time of the small runner.
for (const seed of [1, 2]) {
  test(`sixty actions of the number ${seed} leave the page as the server has it`, async ({ page, app }) => {
    test.slow();
    const next = dice(seed);
    const one = <Item>(items: readonly Item[]) => items[Math.floor(next() * items.length)]!;
    const mistakes: string[] = [];
    page.on("pageerror", (error) => mistakes.push(String(error)));
    // Copies to put in, and enough cards in the collection for more pages.
    await app.sql(`WITH mario AS (SELECT user_id FROM portfolio.app_user WHERE username = 'mario'), more AS (
        INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
        SELECT user_id, variant_id, 'en', 'NM' FROM mario, catalog.printing_variant v
         WHERE NOT EXISTS (SELECT FROM portfolio.holding h WHERE h.user_id = mario.user_id AND h.variant_id = v.variant_id) RETURNING holding_id)
      INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 2, 'purchase', current_date FROM more`);
    await signedIn(page.context(), app, "mario");
    const [{ id } = { id: "" }] = await app.sql<{ id: string }>("SELECT collection_id AS id FROM portfolio.collection WHERE name = $1", [seed % 2 ? "Blue favourites" : "Blue 151"]);
    await app.sql(`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity)
      SELECT c.collection_id, h.holding_id, 1 FROM portfolio.collection c JOIN portfolio.holding h USING (user_id) WHERE c.collection_id = $1 AND c.name = 'Blue favourites' AND h.quantity > h.allocated
      ORDER BY h.holding_id LIMIT 24 ON CONFLICT DO NOTHING`, [id]);

    const press = async (button: ReturnType<Page["locator"]>) => {
      const all = await button.all();
      if (all.length > 0) await one(all).click({ timeout: 700 }).catch(() => {}); // it can go away in the meantime
    };
    const main = page.getByRole("main");
    const ACTIONS: Record<string, () => Promise<unknown>> = {
      "takes a copy out": () => press(pockets(page).getByRole("button", { name: /^Take .* out of the collection$/ })),
      "puts a missing card in": () => press(pockets(page).getByRole("button", { name: /put it in$/ })),
      "moves a card": async () => {
        const links = await pockets(page).getByRole("link").all();
        if (links.length === 0) return;
        await one(links).focus({ timeout: 700 }).catch(() => {});
        await page.keyboard.press("Space");
        for (let i = 0; i < 1 + next() * 3; i++) await page.keyboard.press(one(["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "PageDown"]));
        await page.keyboard.press(one(["Enter", "Enter", "Escape"]));
      },
      "takes a change back": () => press(page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" })),
      "turns the pages": () => press(main.getByRole("button", { name: one(["Next pages", "Previous pages"]) })),
      searches: () => main.getByRole("searchbox").fill(one(["", "", "a", "dragon"]), { timeout: 700 }).catch(() => {}),
      "changes the order": async () => {
        await press(main.getByRole("combobox", { name: "Sort by" }));
        await press(page.getByRole("option"));
      },
      "shows the missing cards": () => press(main.getByRole("switch", { name: "Show the missing cards" })),
      "changes the game": () => press(page.getByRole("banner").getByRole("button", { name: /^(All|Pokémon|Magic|Yu-Gi-Oh!)/ })),
    };

    const done: string[] = [];
    const settled = async () => {
      await page.waitForLoadState("networkidle");
      await expect(page.locator("[aria-busy=true], [data-old], .curl-strip")).toHaveCount(0);
      await page.waitForTimeout(1300); // the address is written when the choices have been still for a moment
    };
    await page.goto(`/collections/${id}`);
    await settled();
    for (let round = 0; round < 6; round++) {
      for (let i = 0; i < 10; i++) {
        const name = one(Object.keys(ACTIONS));
        done.push(name);
        await ACTIONS[name]!();
        await page.waitForTimeout(next() * 200);
        await page.keyboard.press("Escape");
        expect(await pockets(page).evaluateAll((all) => all.filter((pocket) => pocket.childElementCount === 0).length), `a pocket without its frame after: ${done.join(", ")}`).toBe(0);
      }
      await settled();
      expect(mistakes, done.join(", ")).toEqual([]);
      expect(await app.sql(`SELECT h.holding_id FROM portfolio.holding h LEFT JOIN portfolio.collection_item i USING (holding_id) GROUP BY h.holding_id HAVING coalesce(sum(i.quantity), 0) <> h.allocated OR h.allocated > h.quantity`)).toEqual([]);
      const seen = await inside(page);
      await page.reload();
      await settled();
      expect(await inside(page), `the page after a reload, after: ${done.join(", ")}`).toEqual(seen);
    }
  });
}
