// A source of pictures for the tests: a small server that answers for every site, and remembers what it was asked. The pictures are coloured rectangles.
import { createServer } from "node:http";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { asOwner } from "./cards.ts";

export type Reply = { status?: number; body?: Buffer | string; headers?: Record<string, string>; after?: number; silent?: true };
/** What each address answers, and `every` address without a line of its own. Otherwise it is 404. */
export const replies = new Map<string, Reply>();
export const every: { reply?: Reply | ((address: string) => Reply) } = {};
/** Every request that left the server, in order, and how many were open together. */
export let asked: { address: string; at: number; agent: string | undefined }[] = [];
export const open = { now: 0, most: 0 };
export const addresses = () => asked.map(({ address }) => address);

const site = createServer((request, response) => {
  const address = decodeURIComponent(request.url!.slice(1));
  asked.push({ address, at: Date.now(), agent: request.headers["user-agent"] });
  open.most = Math.max(open.most, ++open.now);
  response.on("close", () => open.now--);
  const { status = 200, body = "", headers = {}, after = 0, silent } = replies.get(address) ?? (typeof every.reply === "function" ? every.reply(address) : every.reply) ?? { status: 404, body: "not here" };
  if (!silent) setTimeout(() => response.writeHead(status, headers).end(body), after);
});

/** The files in the folder of the images, "ab/ab12….webp". */
export const files = async () => (await readdir(join(process.env.DATA_DIR!, "images"), { recursive: true, withFileTypes: true })).filter((one) => one.isFile()).map(({ name }) => name).sort();

/** Every test starts with an empty folder, and with sources that nobody has asked anything. */
export function withSources() {
  const folders: string[] = [];
  beforeAll(async () => {
    await new Promise<void>((ready) => site.listen(0, "127.0.0.1", ready));
    const { port } = site.address() as AddressInfo;
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (address: string, options: RequestInit) => real(`http://127.0.0.1:${port}/${encodeURIComponent(address)}`, options));
  });
  beforeEach(async () => {
    replies.clear();
    delete every.reply;
    asked = [];
    open.most = open.now;
    const kept = globalThis as { pictureSources?: Map<string, unknown>; pictureFilling?: { failed: Map<string, unknown> } };
    kept.pictureSources?.clear();
    kept.pictureFilling?.failed.clear();
    folders.push((process.env.DATA_DIR = await mkdtemp(join(tmpdir(), "cards-"))));
    await mkdir(join(process.env.DATA_DIR, "images"));
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    site.closeAllConnections();
    site.close();
    for (const folder of folders) await rm(folder, { recursive: true, force: true });
  });
}

/** As large as the ones of TCGdex. Another colour is another picture. */
export const picture = (color = "#336699", { width = 600, height = 825, format = "jpeg" as "jpeg" | "png" | "webp" | "gif" } = {}) =>
  sharp({ create: { width, height, channels: 3, background: color } }).toFormat(format).toBuffer();
/** A symbol like the ones of Magic: one colour, and no size of its own. */
export const drawing = (width = 29, height = 32) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 3}"/></svg>`;

/** Writes the address of a picture in the catalogue. */
export const givePicture = (printingId: string, lang: string, address: string | null) =>
  asOwner((owner) =>
    owner.query(
      "INSERT INTO catalog.printing_i18n (printing_id, lang_code, image_large_url) VALUES ($1, $2, $3) ON CONFLICT (printing_id, lang_code) DO UPDATE SET image_large_url = excluded.image_large_url",
      [printingId, lang, address]));
