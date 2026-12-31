// The pictures of the cards and of the expansions: what is asked to a source, what stays on the disk, and what the browser receives.
import { createHash } from "node:crypto";
import { readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { beforeEach, expect, test, vi } from "vitest";
import { DOOR } from "@/server/images/door.ts";
import * as images from "@/server/images/images.ts";
import { addCards, asOwner, version, withoutCards } from "./cards.ts";
import { done, mario, refused } from "./help.ts";
import { addresses, asked, drawing, every, files, givePicture, picture, replies, withSources } from "./images.help.ts";

withSources();
beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

const YGO = "https://images.ygoprodeck.com/images/cards";
const request = (headers = {}, method = "GET") => new Request("http://localhost/", { headers, method });
type Card = { printingId: string; lang?: string; size?: string };
const ask = ({ printingId, lang = "en", size = "medium" }: Card, headers = {}) => images.card(mario, { printingId, lang, size }, request(headers));
const show = async (card: Card, headers = {}) => done(await ask(card, headers)).data as Response;
const bytesOf = async (answer: Response) => Buffer.from(await answer.arrayBuffer());
const again = ({ printingId, lang = "en" }: Card) => images.readAgain(mario, { printingId, lang }, request({}, "POST"));

/** The name of a picture on the disk, and its files. */
const nameOf = (address: string) => createHash("sha256").update(address).digest("hex").slice(0, 32);
const pathOf = (address: string, end: string) => join(process.env.DATA_DIR!, "images", nameOf(address).slice(0, 2), nameOf(address) + end);
const allOf = (address: string) => ["-large.webp", "-medium.webp", "-small.webp", ".original"].map((end) => nameOf(address) + end);

/** A card with a picture in English at a new address. */
let cards = 0;
async function newCard(address = `${YGO}/${++cards}.jpg`) {
  const { printingId } = await version("LOB-005");
  await givePicture(printingId, "en", address);
  return { printingId, address };
}

test("a picture is asked once, and then comes from the disk in its three sizes", async () => {
  const { printingId, address } = await newCard();
  replies.set(address, { body: await picture() });
  for (const [size, width] of [["small", 128], ["medium", 400], ["large", 600]] as const) { // never larger than the original
    const answer = await show({ printingId, size });
    expect([answer.status, answer.headers.get("content-type"), answer.headers.get("cache-control")]).toEqual([200, "image/webp", "private, max-age=604800"]);
    expect(await sharp(await bytesOf(answer)).metadata()).toMatchObject({ format: "webp", width });
  }
  expect(asked).toEqual([{ address, at: expect.any(Number), agent: "cardcollector/0.1" }]);
  expect(await files()).toEqual(allOf(address));
  expect(await readFile(pathOf(address, ".original"))).toEqual(await picture());
});

test("the cards with the same address have the same files, and a new address is a new picture", async () => {
  const [first, second] = [await newCard(), await version("LOB-001")];
  every.reply = { body: await picture() };
  await givePicture(second.printingId, "en", first.address);
  await show(first);
  await show(second);
  expect(asked).toHaveLength(1);
  const { address } = await newCard();
  await show(first);
  expect(addresses()).toEqual([first.address, address]);
});

test("the browser asks again after a week, and receives nothing when it has the same picture", async () => {
  const card = await newCard();
  replies.set(card.address, { body: await picture() });
  const version = (await show(card)).headers.get("etag")!;
  for (const known of [version, `W/${version}`, `"other", ${version}`]) {
    const answer = await show(card, { "If-None-Match": known });
    expect([answer.status, answer.headers.get("etag"), answer.headers.get("cache-control"), (await bytesOf(answer)).length]).toEqual([304, version, "private, max-age=604800", 0]);
  }
  expect((await show({ ...card, size: "small" }, { "If-None-Match": version })).status).toBe(200);
  replies.set(card.address, { body: await picture("#993333") });
  await again(card);
  const newer = await show(card, { "If-None-Match": version });
  expect(newer.status).toBe(200);
  expect(newer.headers.get("etag")).not.toBe(version);
});

test("what the catalogue does not have is asked to nobody", async () => {
  const card = await newCard();
  every.reply = { body: await picture() };
  expect(await ask({ printingId: "999999999" })).toEqual(refused("notFound"));
  expect(await ask({ ...card, lang: "ja" })).toEqual(refused("notFound"));
  expect(await again({ printingId: "999999999" })).toEqual(refused("notFound"));
  await asOwner((owner) => owner.query("UPDATE catalog.printing_i18n SET image_large_url = NULL, image_small_url = NULL WHERE printing_id = $1", [card.printingId]));
  expect(await ask(card)).toEqual(refused("notFound"));
  for (const address of [
    "https://pictures.example.com/1.jpg", "http://images.ygoprodeck.com/images/cards/1.jpg", "https://images.ygoprodeck.com:8443/1.jpg", "https://images.ygoprodeck.com.example.com/1.jpg",
    "https://192.168.1.10/1.jpg", "file:///etc/passwd", "constructor", "",
  ]) {
    await givePicture(card.printingId, "en", address);
    expect(await ask(card)).toEqual(refused("notFound"));
    expect(await again(card)).toEqual(refused("notFound"));
  }
  expect([asked, await files()]).toEqual([[], []]);
});

test("a source can send to another address of its own, and to no other site", async () => {
  const card = await newCard();
  replies.set(card.address, { status: 302, headers: { location: "/images/cards/moved.jpg" } });
  replies.set(`${YGO}/moved.jpg`, { body: await picture() });
  expect((await show(card)).status).toBe(200);
  for (const location of ["https://pictures.example.com/1.jpg", "http://127.0.0.1:5433/", "http://images.ygoprodeck.com/1.jpg", "https://assets.tcgdex.net/1"]) {
    const other = await newCard();
    replies.set(other.address, { status: 301, headers: { location } });
    expect(await ask(other)).toEqual(refused("sourceNotAnswering"));
    expect(addresses()).not.toContain(location);
  }
  const loop = await newCard();
  replies.set(loop.address, { status: 302, headers: { location: loop.address } });
  expect(await ask(loop)).toEqual(refused("sourceNotAnswering"));
  expect(addresses().filter((address) => address === loop.address)).toHaveLength(4);
});

test("ten people who want the same new picture wait for one copy, and it arrives also when they have gone away", async () => {
  const card = await newCard();
  replies.set(card.address, { body: await picture(), after: 100 });
  const gone = new AbortController();
  const input = { printingId: card.printingId, lang: "en", size: "small" };
  const all = Array.from({ length: 10 }, () => images.card(mario, input, new Request("http://localhost/", { signal: gone.signal })));
  gone.abort();
  for (const answer of await Promise.all(all)) expect((done(answer).data as Response).status).toBe(200);
  expect([asked.length, await files()]).toEqual([1, allOf(card.address)]);
});

const HALF = async (format: "jpeg" | "png" | "webp") => {
  const noise = await sharp({ create: { width: 600, height: 825, channels: 3, background: "#888888", noise: { type: "gaussian", mean: 128, sigma: 40 } } }).toFormat(format).toBuffer();
  return noise.subarray(0, noise.length / 2);
};
test.each<[string, () => Promise<Buffer | string> | string, number?]>([
  ["a page of HTML with the status 200", () => "<!doctype html><title>Sorry</title>"], ["nothing", () => ""],
  ["half a JPEG", () => HALF("jpeg")], ["half a PNG", () => HALF("png")], ["half a WebP", () => HALF("webp")],
  ["a GIF", () => picture("#336699", { format: "gif" })], ["a drawing in place of a card", () => drawing()],
  ["more than 5 MB", async () => Buffer.concat([await picture(), Buffer.alloc(5 * 1024 * 1024)])],
  ["an error", () => "", 500], ["a redirect to nowhere", () => "", 302],
])("%s is not a picture, and leaves nothing on the disk", async (_, body, status = 200) => {
  const card = await newCard();
  replies.set(card.address, { status, body: await body() });
  expect(await ask(card)).toEqual(refused("sourceNotAnswering"));
  expect(await files()).toEqual([]);
  replies.set(card.address, { body: await picture() }); // the next request tries again
  expect((await show(card)).status).toBe(200);
});

test("a picture that the source does not have is remembered for a week", async () => {
  const card = await newCard();
  expect(await ask(card)).toEqual(refused("notFound"));
  expect(await ask({ ...card, size: "small" })).toEqual(refused("notFound"));
  expect([asked.length, await files()]).toEqual([1, [`${nameOf(card.address)}.none`]]);
  const weekAgo = Date.now() / 1000 - 7 * 86_400 - 60;
  await utimes(pathOf(card.address, ".none"), weekAgo, weekAgo);
  expect(await ask(card)).toEqual(refused("notFound"));
  expect(await ask(card)).toEqual(refused("notFound"));
  expect(asked).toHaveLength(2);
  replies.set(card.address, { body: await picture() });
  expect(done(await again(card)).data).toEqual({ changed: true }); // the button asks in any case
  expect(await files()).toEqual(allOf(card.address));
});

test("a size that is missing is made again without asking the source", async () => {
  const card = await newCard();
  replies.set(card.address, { body: await picture() });
  const before = await bytesOf(await show({ ...card, size: "small" }));
  await rm(pathOf(card.address, "-small.webp"));
  expect(await bytesOf(await show({ ...card, size: "small" }))).toEqual(before);
  expect(asked).toHaveLength(1);
  await rm(pathOf(card.address, "-small.webp"));
  await writeFile(pathOf(card.address, ".original"), "broken");
  expect(await bytesOf(await show({ ...card, size: "small" }))).toEqual(before);
  expect(asked).toHaveLength(2);
});

test("the button reads the picture again, and says whether something here has changed", async () => {
  const card = await newCard();
  replies.set(card.address, { body: await picture() });
  await show(card);
  expect(done(await again(card)).data).toEqual({ changed: false });
  for (const end of [".original", "-medium.webp"]) {
    await writeFile(pathOf(card.address, end), await picture("#993333", { format: "webp" })); // changed by hand
    expect(done(await again(card)).data).toEqual({ changed: true });
    expect(done(await again(card)).data).toEqual({ changed: false });
  }
  await rm(pathOf(card.address, "-large.webp"));
  expect(done(await again(card)).data).toEqual({ changed: true });

  const before = await bytesOf(await show(card));
  replies.set(card.address, { status: 500 });
  expect(await again(card)).toEqual(refused("sourceNotAnswering"));
  replies.set(card.address, { status: 404 });
  expect(await again(card)).toEqual(refused("notFound"));
  expect(await bytesOf(await show(card))).toEqual(before);
  expect(await files()).toEqual(allOf(card.address));

  replies.set(card.address, { body: await picture("#993333") });
  expect(done(await again(card)).data).toEqual({ changed: true });
  expect(await bytesOf(await show(card))).not.toEqual(before);
});

test("the button asks the source also while the first copy is on its way", async () => {
  const card = await newCard();
  replies.set(card.address, { body: await picture(), after: 100 });
  const first = ask(card);
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect(done(await again(card)).data).toEqual({ changed: false });
  expect((done(await first).data as Response).status).toBe(200);
  expect(asked).toHaveLength(2);
});

test("a folder that is not there is an error of ours, not of the source", async () => {
  const card = await newCard();
  every.reply = { body: await picture() };
  await rm(join(process.env.DATA_DIR!, "images"), { recursive: true });
  for (let i = 0; i < 6; i++) expect(await ask(card)).toEqual(refused("unexpected", { reference: expect.any(String) }));
  expect(asked).toHaveLength(6); // it is not left alone
});

// ---------- expansions ----------

const setPicture = async (address: string, kind: "symbol" | "logo") => {
  const { setId } = await version("fin 115", "foil");
  await asOwner((owner) => owner.query(`UPDATE catalog.card_set SET ${kind === "symbol" ? "icon_url" : "logo_url"} = $2 WHERE set_id = $1`, [setId, address]));
  return images.set(mario, { setId, kind }, request());
};
const sizeOf = async (answer: Awaited<ReturnType<typeof setPicture>>) => {
  const { width, height, hasAlpha } = await sharp(await bytesOf(done(answer).data as Response)).metadata();
  return [width, height, hasAlpha];
};

test("a drawing is drawn as large as its box, and is never sent as it is", async () => {
  every.reply = { body: drawing(29, 32) };
  expect(await sizeOf(await setPicture("https://svgs.scryfall.io/sets/one.svg?1", "symbol"))).toEqual([174, 192, true]);
  every.reply = { body: drawing(2000, 100) };
  expect(await sizeOf(await setPicture("https://svgs.scryfall.io/sets/two.svg?1", "logo"))).toEqual([480, 24, true]);
  every.reply = { body: '<svg xmlns="http://www.w3.org/2000/svg" width="100000" height="100000"/>' };
  expect(await setPicture("https://svgs.scryfall.io/sets/three.svg?1", "symbol")).toEqual(refused("sourceNotAnswering"));
});

test("a picture of an expansion fits in its box, and a small one stays small", async () => {
  every.reply = { body: await picture("#336699", { width: 500, height: 400, format: "png" }) };
  expect(await sizeOf(await setPicture("https://assets.tcgdex.net/univ/xy/xy8/symbol", "symbol"))).toEqual([192, 154, false]);
  every.reply = { body: await picture("#336699", { width: 25, height: 25, format: "png" }) };
  expect(await sizeOf(await setPicture("https://assets.tcgdex.net/en/xy/xy8/logo", "logo"))).toEqual([25, 25, false]);
  const card = await newCard("https://assets.tcgdex.net/en/xy/xy8/1");
  every.reply = { body: await picture() };
  expect((await show(card)).status).toBe(200);
  expect(addresses()).toEqual(["https://assets.tcgdex.net/univ/xy/xy8/symbol.png", "https://assets.tcgdex.net/en/xy/xy8/logo.png", "https://assets.tcgdex.net/en/xy/xy8/1/high.webp"]);
});

test("an expansion without a picture, and one that does not exist", async () => {
  const { setId } = await version("MRD-005");
  for (const kind of ["symbol", "logo"] as const) {
    expect(await images.set(mario, { setId, kind }, request())).toEqual(refused("notFound"));
    expect(await images.set(mario, { setId: "999999999", kind }, request())).toEqual(refused("notFound"));
  }
  expect(asked).toEqual([]);
});

// ---------- the login ----------

const door = (place: number) => images.door(null, { place: String(place) }, request());

test("the login has nine pictures in English, and only of cards that the catalogue has", async () => {
  every.reply = { body: await picture() };
  await withoutCards();
  for (let place = 1; place <= 9; place++) expect(await door(place)).toEqual(refused("notFound"));
  expect(asked).toEqual([]);
  for (const place of [0, 10]) expect(await door(place)).toMatchObject({ error: { code: "invalidInput" } });

  const sets = [...new Set(DOOR.map(({ set }) => set))].map((code) => ({ code, game: DOOR.find(({ set }) => set === code)!.game }));
  await addCards(...sets.map(({ code, game }) => ({
    game, code, slug: code, name: code, released: null,
    cards: DOOR.filter(({ set }) => set === code).map(({ number, name }) => ({ number, name, rarity: "Rare", versions: { normal: null } })),
  })));
  await addCards({ game: "pokemon", code: "MEW", slug: "MEW", name: "MEW", released: null, cards: [{ number: "173", name: "Pikachu", rarity: "Common", versions: { normal: null } }] });
  const given = [];
  for (const [i, card] of DOOR.entries()) {
    if ("picture" in card) { // it needs no address in the catalogue
      given.push(card.picture);
      continue;
    }
    const { printingId } = await version(card.game === "yugioh" ? card.number : `${card.set} ${card.number}`, null, card.number === "173" ? { rarity: "Common" } : {});
    await givePicture(printingId, "it", "https://cards.scryfall.io/italian.webp"); // the login is always in English
    expect(await door(i + 1)).toEqual(refused("notFound"));
    given.push(`https://cards.scryfall.io/${i}.webp`);
    await givePicture(printingId, "en", given[i]!); // of the two with the number 173, the one that has a picture
  }
  for (let place = 1; place <= 9; place++) {
    const answer = done(await door(place)).data as Response;
    expect(await sharp(await bytesOf(answer)).metadata()).toMatchObject({ format: "webp", width: 400 });
  }
  expect(addresses()).toEqual(given);
});
