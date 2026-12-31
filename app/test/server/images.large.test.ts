// How long a picture takes when it is on the disk, and the background when it has nothing to do, with 163,000 cards and 10,000 kinds of owned copies.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import { DOOR, doorAddress } from "@/server/images/door.ts";
import { fillPictures, ownedAddresses } from "@/server/images/fill.ts";
import * as images from "@/server/images/images.ts";
import { pictureAt } from "@/server/images/pictures.ts";
import { asOwner } from "./cards.ts";
import { done, mario } from "./help.ts";
import { asked, every, picture, withSources } from "./images.help.ts";
import { quick } from "./times.ts";

withSources();
beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

const ENGLISH = "https://images.ygoprodeck.com/images/cards/";
beforeAll(async () => {
  // One address in three printings, and half of the cards in Italian too.
  await asOwner(async (owner) => {
    await owner.query(`
      INSERT INTO catalog.printing_i18n AS i (printing_id, lang_code, image_large_url)
      SELECT printing_id, lang, $1 || lang || (printing_id / 3) || '.jpg' FROM catalog.printing, unnest('{en,it}'::text[]) lang WHERE lang = 'en' OR printing_id % 2 = 0
      ON CONFLICT (printing_id, lang_code) DO UPDATE SET image_large_url = excluded.image_large_url`, [ENGLISH]);
    await owner.query("ANALYZE catalog.printing_i18n");
  });
});

test("a picture that is on the disk", async () => {
  every.reply = { body: await picture() };
  const { rows: [card] } = await sql<{ id: string }>`SELECT printing_id AS id FROM catalog.printing ORDER BY printing_id DESC LIMIT 1`.execute(db);
  const show = async () => done(await images.card(mario, { printingId: card!.id, lang: "en", size: "medium" }, new Request("http://localhost/")));
  await quick(20, "a picture", show);
  expect(asked).toHaveLength(1);
  await quick(200, "60 pictures", () => Promise.all(Array.from({ length: 60 }, show)));
  await quick(10, "a picture of the login", () => doorAddress(DOOR[4]));
});

test("a round that finds every picture", async () => {
  expect((await ownedAddresses()).length).toBeGreaterThan(5000);
  await quick(200, "the addresses of the owned cards", ownedAddresses);
  const images = join(process.env.DATA_DIR!, "images");
  for (const address of await ownedAddresses()) {
    const { name } = pictureAt(address, "card")!;
    await mkdir(join(images, name.slice(0, 2)), { recursive: true });
    await writeFile(join(images, name.slice(0, 2), `${name}.original`), "");
  }
  const { pictureFilling: filling } = globalThis as { pictureFilling?: { working: boolean } };
  await quick(1000, "a round", async () => {
    fillPictures();
    while (filling!.working) await new Promise((later) => setImmediate(later));
  });
  expect(asked).toEqual([]);
});
