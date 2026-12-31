// The pictures of the owned cards, which arrive in the background. The seconds between them are short here.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import { fillPictures, ownedAddresses } from "@/server/images/fill.ts";
import * as images from "@/server/images/images.ts";
import { ofCopy, printingBrief } from "@/server/sql/printing.ts";
import type { Viewer } from "@/server/session.ts";
import { asOwner, version } from "./cards.ts";
import { done, mario, newPerson, own } from "./help.ts";
import { addresses, asked, every, files, givePicture, picture, replies, withSources } from "./images.help.ts";

const time = vi.hoisted(() => ({ faster: 50, sleeps: [] as number[], free: 50 }));
vi.mock("node:timers/promises", async (original) => {
  const { setTimeout } = await original<typeof import("node:timers/promises")>();
  return { setTimeout: (ms: number) => (time.sleeps.push(ms), setTimeout(ms / time.faster)) };
});
vi.mock("node:fs/promises", async (original) => ({ ...(await original<typeof import("node:fs/promises")>()), statfs: async () => ({ bavail: time.free, blocks: 100 }) }));

withSources();
const log = vi.spyOn(console, "log");
const clock = { ahead: 0 };
const now = Date.now;
beforeEach(async () => {
  log.mockReset().mockImplementation(() => {});
  Object.assign(time, { sleeps: [], free: 50 });
  clock.ahead = 0;
  vi.spyOn(Date, "now").mockImplementation(() => now() + clock.ahead);
  await asOwner(async (owner) => {
    await owner.query("DELETE FROM portfolio.holding");
    await owner.query("UPDATE catalog.printing_i18n SET image_large_url = NULL, image_small_url = NULL");
  });
  every.reply = { body: await picture() };
});

const SITE = "https://images.ygoprodeck.com";
/** A copy of a card whose English picture has this address. The later it is made, the newer it is. */
async function copyOf(code: string, address: string, who: Viewer = mario) {
  const { printingId, variantId } = await version(code);
  await givePicture(printingId, "en", address);
  await own(who, variantId);
  return printingId;
}
const lines = () => log.mock.calls.map(([text]) => JSON.parse(text as string) as Record<string, unknown>).filter(({ operation }) => operation === "images.fill");
const working = () => (globalThis as { pictureFilling?: { working: boolean } }).pictureFilling!.working;
const still = () => vi.waitFor(() => expect(working()).toBe(false), { timeout: 20_000, interval: 5 });
/** One round, and its line in the log. */
async function round() {
  const before = lines().length;
  fillPictures();
  await still();
  await new Promise((later) => setTimeout(later, 5));
  return lines().slice(before);
}
const line = (rest: object) => [{ at: expect.any(String), operation: "images.fill", user: null, ms: expect.any(Number), result: "ok", copied: 0, failed: 0, ...rest }];

test("the newest first, each address once, one in a second, and only what is not here", async () => {
  await copyOf("LOB-005", `${SITE}/old`);
  await copyOf("LOB-001", `${SITE}/shared`);
  await copyOf("MRD-005", "https://pictures.example.com/1.jpg"); // a wrong row does not stop the others
  await copyOf("MRD-127", `${SITE}/shared`, await newPerson());
  const none = await own(mario, (await version("LOB-010")).variantId);
  await givePicture((await version("LOB-010")).printingId, "en", `${SITE}/sold`);
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (${none}, -1, 'sale')`.execute(db);
  expect(await round()).toEqual(line({ copied: 2 }));
  expect(addresses()).toEqual([`${SITE}/shared`, `${SITE}/old`]);
  expect(time.sleeps.filter((ms) => ms === 1000)).toHaveLength(2);
  expect(await round()).toEqual([]); // nothing to do, nothing to say
  await rm(join(process.env.DATA_DIR!, "images", (await files())[0]!.slice(0, 2)), { recursive: true });
  expect(await round()).toEqual(line({ copied: 1 }));
  expect(asked).toHaveLength(3);
});

test("the language is the one that the screens ask for a copy", async () => {
  const cards = await Promise.all(["LOB-005", "MEW 006", "fin 115", "BS 58", "MRD-127", "LOB-001"].map((code) => version(code, code === "BS 58" ? "unlimited" : undefined)));
  const languages = [["it", "en", "fr"], ["en"], ["it"], ["fr"], ["fr", "it"], []];
  for (const [i, { printingId, variantId }] of cards.entries()) {
    for (const lang of languages[i]!) await givePicture(printingId, lang, `${SITE}/${i}/${lang}`);
    for (const lang of ["it", "en", "fr"]) await own(mario, variantId, 1, { lang });
  }
  for (const language of ["en", "it"] as const) {
    await sql`UPDATE portfolio.app_user SET ui_lang = ${language} WHERE user_id = ${mario.userId}`.execute(db);
    const { rows } = await sql<{ id: string; picture: { lang: string } | null }>`
      SELECT p.printing_id AS id, ${printingBrief({ ...mario, language }, "p", ofCopy(sql`h.lang_code`))} -> 'picture' AS picture
        FROM portfolio.holding h JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id) WHERE h.user_id = ${mario.userId}`.execute(db);
    const shown = rows.flatMap(({ id, picture }) => (picture ? [`${SITE}/${cards.findIndex(({ printingId }) => printingId === id)}/${picture.lang}`] : []));
    expect(rows).toHaveLength(18);
    expect(new Set(await ownedAddresses())).toEqual(new Set(shown));
  }
});

test("a card that is added meanwhile goes before the others", async () => {
  for (const [i, code] of ["LOB-005", "LOB-001", "MRD-005", "MRD-127"].entries()) await copyOf(code, `${SITE}/${i}`);
  fillPictures();
  await vi.waitFor(() => expect(asked).toHaveLength(1), { interval: 1 });
  await copyOf("LOB-010", `${SITE}/new`);
  fillPictures();
  await still();
  const order = addresses();
  expect(order).toHaveLength(5);
  expect(order[0]).toBe(`${SITE}/3`);
  expect(order.indexOf(`${SITE}/new`)).toBeLessThan(4);
  expect(order.filter((address) => address !== `${SITE}/new`)).toEqual([3, 2, 1, 0].map((i) => `${SITE}/${i}`));
});

test("it stands still while somebody waits for a picture, and both have one copy of the same one", async () => {
  await copyOf("LOB-005", `${SITE}/a`);
  await copyOf("LOB-001", `${SITE}/b`);
  const { printingId } = await version("MRD-005");
  await givePicture(printingId, "en", "https://assets.tcgdex.net/slow");
  replies.set("https://assets.tcgdex.net/slow/high.webp", { body: await picture(), after: 300 });
  const show = (id: string) => images.card(mario, { printingId: id, lang: "en", size: "small" }, new Request("http://localhost/"));
  const visit = show(printingId);
  await vi.waitFor(() => expect(asked).toHaveLength(1), { interval: 1 });
  fillPictures();
  await new Promise((later) => setTimeout(later, 150));
  expect(asked).toHaveLength(1);
  done(await visit);
  await still();
  expect(asked).toHaveLength(3);

  const id = await copyOf("LOB-010", `${SITE}/c`);
  replies.set(`${SITE}/c`, { body: await picture(), after: 100 });
  fillPictures();
  await vi.waitFor(() => expect(asked).toHaveLength(4), { interval: 1 });
  done(await show(id));
  await still();
  expect(asked).toHaveLength(4);
});

test("what fails is tried once more in the next round, and then after a day", async () => {
  await copyOf("LOB-005", `${SITE}/bad`);
  await copyOf("LOB-001", `${SITE}/good`);
  replies.set(`${SITE}/bad`, { status: 500 });
  expect(await round()).toEqual(line({ copied: 1, failed: 1 }));
  expect(await round()).toEqual(line({ failed: 1 }));
  expect(await round()).toEqual([]);
  clock.ahead = 25 * 3_600_000;
  expect(await round()).toEqual(line({ failed: 1 }));
  expect(await round()).toEqual(line({ failed: 1 }));
  expect(await round()).toEqual([]);
  replies.delete(`${SITE}/bad`);
  done(await images.card(mario, { printingId: (await version("LOB-005")).printingId, lang: "en", size: "small" }, new Request("http://localhost/"))); // somebody looks at it
  expect(asked).toHaveLength(6);
  expect(await round()).toEqual([]);
});

test("the pictures of a source that is left alone wait for it, and the others go on", async () => {
  await copyOf("LOB-005", `${SITE}/a`);
  await copyOf("LOB-001", `${SITE}/b`);
  await copyOf("MRD-005", "https://assets.tcgdex.net/1");
  await copyOf("MRD-127", `${SITE}/refused`);
  replies.set(`${SITE}/refused`, { status: 429 });
  expect(await round()).toEqual(line({ copied: 1, failed: 1 }));
  expect(await round()).toEqual([]);
  replies.delete(`${SITE}/refused`);
  clock.ahead = 61 * 60_000;
  expect(await round()).toEqual(line({ copied: 3 }));
});

test("a picture that the source does not have is not asked again", async () => {
  await copyOf("LOB-005", `${SITE}/nowhere`);
  replies.set(`${SITE}/nowhere`, { status: 404 });
  expect(await round()).toEqual([]);
  expect(await round()).toEqual([]);
  expect(asked).toHaveLength(1);
});

test("an almost full disk, a disk that does not work and a database that is away end the round, and the next one goes on", async () => {
  await copyOf("LOB-005", `${SITE}/a`);
  await copyOf("LOB-001", `${SITE}/b`);
  time.free = 9;
  expect(await round()).toEqual(line({ result: "noSpace" }));
  time.free = 50;
  const wrong = { result: "unexpected", reference: expect.any(String), error: expect.any(String), stack: expect.any(String) };
  const folder = process.env.DATA_DIR!;
  process.env.DATA_DIR = join(folder, "nowhere");
  expect(await round()).toEqual(line(wrong));
  expect(asked).toHaveLength(1);
  process.env.DATA_DIR = folder;
  await asOwner((owner) => owner.query("ALTER TABLE portfolio.holding RENAME TO away"));
  expect(await round()).toEqual(line(wrong));
  await asOwner((owner) => owner.query("ALTER TABLE portfolio.away RENAME TO holding"));
  expect(await round()).toEqual(line({ copied: 2 }));
});
