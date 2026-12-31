import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, vi } from "vitest";
import * as images from "@/server/images/images.ts";
import { copy, pictureAt } from "@/server/images/pictures.ts";
import { asOwner, version } from "../cards.ts";
import { samples } from "../every.ts";

// The sources are never asked here: every address of them is the same green rectangle.
const folder = await mkdtemp(join(tmpdir(), "cards-"));
await mkdir(join(folder, "images"));
process.env.DATA_DIR = folder; // never the one of who runs the tests
afterAll(() => rm(folder, { recursive: true }));
const green = await sharp({ create: { width: 600, height: 825, channels: 3, background: "#2f7d4f" } }).jpeg().toBuffer();
vi.stubGlobal("fetch", async () => new Response(new Uint8Array(green)));

const CARD = "https://images.ygoprodeck.com/images/cards/1.jpg";
const SYMBOL = "https://assets.tcgdex.net/univ/base/base1/symbol";

/** A card and an expansion with a picture, already on the disk: the same question has to have the same answer twice. */
async function withPictures() {
  const { printingId, setId } = await version("LOB-005", "first");
  await asOwner(async (owner) => {
    await owner.query("UPDATE catalog.printing_i18n SET image_large_url = $2 WHERE printing_id = $1 AND lang_code = 'en'", [printingId, CARD]);
    await owner.query("UPDATE catalog.card_set SET icon_url = $2 WHERE set_id = $1", [setId, SYMBOL]);
  });
  await copy(pictureAt(CARD, "card")!);
  await copy(pictureAt(SYMBOL, "symbol")!);
  return { printingId, setId };
}

export default samples(images, {
  card: { inputs: async () => [{ printingId: (await withPictures()).printingId, lang: "en", size: "small" }] },
  set: { inputs: async () => [{ setId: (await withPictures()).setId, kind: "symbol" }] },
  door: { inputs: async () => (await withPictures(), [{ place: "5" }]) },
  readAgain: { inputs: async () => [{ printingId: (await withPictures()).printingId, lang: "en" }] },
});
