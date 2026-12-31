// The photos of the copies: what comes in, who sees it, and that no row is ever without its file (WU-46, steps 8 to 14).
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { MAX_PHOTOS } from "@/contracts/photos.ts";
import * as cardPage from "@/server/card-page/card-page.ts";
import { undo } from "@/server/changes/changes.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import * as photos from "@/server/photos/photos.ts";
import { sizesOf } from "@/server/photos/sizes.ts";
import type { Viewer } from "@/server/session.ts";
import { asOwner, version } from "./cards.ts";
import { call, done, gone, mario, newPerson, own, refused } from "./help.ts";
import { HEIC, heicOfTwo } from "./photos.help.ts";

const plain = (width = 60, height = 40, background = "#2f7d4f") => sharp({ create: { width, height, channels: 3, background } });

let who: Viewer;
let holdingId: string;
let folder: string;
let blue: Buffer;
let log = vi.spyOn(console, "log");
beforeAll(async () => {
  process.env.DATA_DIR = await mkdtemp(join(tmpdir(), "photos-"));
  folder = join(process.env.DATA_DIR, "photos");
  blue = await plain().jpeg().toBuffer();
});
afterAll(() => rm(process.env.DATA_DIR!, { recursive: true }));
beforeEach(async () => {
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  await rm(folder, { recursive: true, force: true });
  await mkdir(join(folder, "small"), { recursive: true });
  who = await newPerson();
  holdingId = await own(who, (await version("LOB-005", "first")).variantId);
});

const send = (bytes: Uint8Array = blue, uploadId: string = crypto.randomUUID(), to = holdingId, by = who) =>
  photos.add(by, { holdingId: to, uploadId }, new Request("http://localhost/api/photos", { method: "POST", body: new Uint8Array(bytes) }));
type Saved = { photo: { photoId: string; addedAt: string } };
/** Saves a photo and answers with its id. */
const add = async (...input: Parameters<typeof send>) => {
  const answer = await send(...input);
  if (!answer.ok) throw new Error(`refused with ${answer.error.code}`);
  return (answer.data as Saved).photo.photoId;
};
const codesOf = (answers: Awaited<ReturnType<typeof send>>[]) => answers.map((answer) => (answer.ok ? "ok" : answer.error.code)).sort();
const look = (photoId: string, size: "small" | "large", { by = who, known = "" } = {}) =>
  photos.picture(by, { photoId, size }, new Request("http://localhost/", { headers: known ? { "If-None-Match": known } : {} }));
const seen = async (photoId: string, size: "small" | "large" = "large") => {
  const answer = await look(photoId, size);
  return answer.ok ? Buffer.from(await (answer.data as Response).arrayBuffer()) : null;
};
const remove = async (photoId: string) => done(await photos.remove(who, call({ photoId }))).changeId!;
const takeBack = (changeId: string) => undo(who, call({ changeId }));
const missing = refused("undoRefused", { reason: "missing", copies: null, collections: [] });

const rowsOf = async ({ userId }: Viewer) =>
  (await sql<{ id: string; name: string }>`
    SELECT f.photo_id::text AS id, f.file_name AS name FROM portfolio.holding_photo f JOIN portfolio.holding USING (holding_id) WHERE user_id = ${userId} ORDER BY f.photo_id`.execute(db)).rows;
const list = async (...path: string[]) => (await readdir(join(folder, ...path)).catch(() => [] as string[])).sort();
const today = async () => (await sql<{ day: string }>`SELECT current_date::text AS day`.execute(db)).rows[0]!.day;
/** The rows and the files say the same photos, in the two sizes, and nothing is half written. */
async function expectWhole(photosThere: number) {
  const names = (await rowsOf(who)).map(({ name }) => name).sort();
  expect(names).toHaveLength(photosThere);
  expect((await list()).filter((name) => name.endsWith(".jpg"))).toEqual(names);
  expect(await list("small")).toEqual(names);
}

describe("what comes in", () => {
  test("is saved upright in two sizes, as a JPEG that says nothing of the telephone", async () => {
    const [left, right] = [await plain(1500, 2000, "#c03030").png().toBuffer(), plain(3000, 2000, "#3050c0")];
    const photo = await right.composite([{ input: left, left: 0, top: 0 }]).jpeg()
      .withExif({ IFD0: { Make: "Telephone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "45/1 0/1 0/1" } }).withXmp("<x:xmpmeta xmlns:x='adobe:ns:meta/'/>").withMetadata({ orientation: 6 }).toBuffer();
    expect(await sharp(photo).metadata()).toMatchObject({ orientation: 6, exif: expect.any(Buffer) });
    const id = await add(photo);
    const [large, small] = [(await seen(id))!, (await seen(id, "small"))!];
    for (const [bytes, width, height] of [[large, 1333, 2000], [small, 213, 320]] as const) {
      const { format, exif, xmp, iptc, orientation, ...found } = await sharp(bytes).metadata();
      expect([format, found.width, found.height, exif, xmp, iptc, orientation]).toEqual(["jpeg", width, height, undefined, undefined, undefined, undefined]);
    }
    // The left side of what the telephone has saved is the top of what the person sees.
    const { data } = await sharp(large).extract({ left: 600, top: 100, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect([data[0]! > 150, data[2]! < 100]).toEqual([true, true]);
    await expectWhole(1);
  });

  test.each([
    ["JPEG", () => plain().jpeg().toBuffer()], ["PNG", () => plain().png().toBuffer()], ["WebP", () => plain().webp().toBuffer()], ["HEIC", async () => HEIC],
  ])("can be %s, and does not become larger than it was", async (_, made) => {
    const bytes = await made();
    const { width, height } = await sharp(bytes).metadata();
    const id = await add(bytes);
    for (const size of ["small", "large"] as const) expect(await sharp((await seen(id, size))!).metadata()).toMatchObject({ format: "jpeg", width, height });
  });

  test("keeps the colours of a HEIC photo, and what is transparent becomes white", async () => {
    const pixel = async (id: string, left: number) => [...(await sharp((await seen(id))!).extract({ left, top: 20, width: 1, height: 1 }).raw().toBuffer())];
    const heic = await add(HEIC);
    const [red, blueSide] = [await pixel(heic, 8), await pixel(heic, 56)];
    expect([red[0]! > 170, red[2]! < 80, blueSide[0]! < 80, blueSide[2]! > 170]).toEqual([true, true, true, true]);
    const glass = await add(await sharp({ create: { width: 60, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer());
    expect((await pixel(glass, 30)).every((value) => value > 250)).toBe(true);
  });

  test("of a HEIC file with two pictures, is the one that the file calls the main one", async () => {
    const sizeOf = async (main: "first" | "second") => {
      const { width, height } = await sharp((await seen(await add(heicOfTwo({ columns: 2, rows: 1, main }))))!).metadata();
      return [width, height];
    };
    expect(await sizeOf("first")).toEqual([2000, 1000]);
    expect(await sizeOf("second")).toEqual([1024, 1024]);
  });

  test("is opened one at a time, because a small file can take hundreds of megabytes", async () => {
    const ended: string[] = [];
    const bytesOf = async (picture: Promise<Buffer>) => new Uint8Array(await picture);
    const [large, small] = [await bytesOf(plain(5000, 5000).png().toBuffer()), await bytesOf(plain().png().toBuffer())];
    await Promise.all([["large", large], ["none", new Uint8Array(4)], ["small", small]].map(([name, bytes]) => sizesOf(bytes as typeof large).then(() => ended.push(name as string))));
    expect(ended).toEqual(["large", "none", "small"]);
  });

  const half = (bytes: Buffer) => bytes.subarray(0, Math.floor(bytes.length / 2));
  /** With enough detail that half of the file is half of the picture. */
  const noise = () => sharp({ create: { width: 300, height: 300, channels: 3, background: "#777", noise: { type: "gaussian", mean: 120, sigma: 40 } } });
  test.each([
    ["nothing", async () => Buffer.alloc(0)],
    ["a text called .jpg", async () => Buffer.from("this is not a photo")],
    ["a page", async () => Buffer.from("<!doctype html><script>alert(1)</script>")],
    ["GIF", () => plain().gif().toBuffer()],
    ["AVIF", () => plain().avif().toBuffer()],
    ["TIFF", () => plain().tiff().toBuffer()],
    ["a drawing", async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')],
    ["half a JPEG", async () => half(await noise().jpeg().toBuffer())],
    ["half a PNG", async () => half(await noise().png().toBuffer())],
    ["half a WebP", async () => half(await noise().webp().toBuffer())],
    ["half a HEIC", async () => half(HEIC)],
    ["the start of a HEIC, and nothing else", async () => HEIC.subarray(0, 36)],
    ["only the first bytes of a JPEG", async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0])],
    ["a hundred million pixels", () => plain(10_000, 10_000).png().toBuffer()],
    ["a HEIC that says 400 by 400, the middle of five hundred million pixels", async () => heicOfTwo({ columns: 22, rows: 22, main: "first", cut: 400 })],
  ])("is not a picture: %s", async (_, made) => {
    expect(await send(await made())).toEqual(refused("notAPicture"));
    expect([await list(), await list("small"), await rowsOf(who)]).toEqual([["small"], [], []]);
  });

  test("stops at ten megabytes, whatever the header says", async () => {
    const body = () => new ReadableStream<Uint8Array>({ pull: (to) => to.enqueue(new Uint8Array(1024 * 1024)) }); // it never ends
    const maxBytes = 10 * 1024 * 1024;
    const request = (headers = {}) => new Request("http://localhost/api/photos", { method: "POST", body: body(), headers, duplex: "half" } as RequestInit);
    for (const headers of [{}, { "Content-Length": "1000" }, { "Content-Length": String(maxBytes + 1) }]) {
      expect(await photos.add(who, { holdingId, uploadId: crypto.randomUUID() }, request(headers))).toEqual(refused("fileTooLarge", { maxBytes }));
    }
  });
});

describe("how many", () => {
  test("nine together on a kind that has one: five are saved", async () => {
    await add();
    const answers = await Promise.all(Array.from({ length: 9 }, () => send()));
    expect(codesOf(answers)).toEqual([...Array<string>(5).fill("ok"), ...Array<string>(4).fill("tooManyPhotos")]);
    await expectWhole(MAX_PHOTOS);
    const unread = new Request("http://localhost/api/photos", { method: "POST", body: new Uint8Array(blue) });
    expect(await photos.add(who, { holdingId, uploadId: crypto.randomUUID() }, unread)).toEqual(refused("tooManyPhotos", { limit: MAX_PHOTOS }));
    expect(unread.bodyUsed).toBe(false);
  });

  test("the same upload three times together, and once more when there are six, is one photo", async () => {
    const uploadId = crypto.randomUUID();
    const answers = await Promise.all([send(blue, uploadId), send(blue, uploadId.toUpperCase()), send(blue, uploadId)]);
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    await expectWhole(1);
    for (let i = 1; i < MAX_PHOTOS; i++) await add();
    expect(await send(blue, uploadId)).toEqual(answers[0]);
    await expectWhole(MAX_PHOTOS);
  });

  test("the copies of somebody else, and of nobody, are not there, and two people can have the same upload", async () => {
    const other = await newPerson();
    const uploadId = crypto.randomUUID();
    expect(await send(blue, uploadId, holdingId, other)).toEqual(refused("notFound"));
    expect(await send(blue, uploadId, "999999999")).toEqual(refused("notFound"));
    const mine = await add(blue, uploadId);
    expect(await add(blue, uploadId, await own(other, (await version("LOB-005", "first")).variantId), other)).not.toBe(mine);
    expect(await list("small")).toHaveLength(2);
  });

  test("nobody adds to a deleted account", async () => {
    const { rows: [first] } = await sql<{ id: string }>`SELECT holding_id::text AS id FROM portfolio.holding WHERE user_id = ${gone.userId} ORDER BY holding_id LIMIT 1`.execute(db);
    expect(await send(blue, undefined, first!.id, gone)).toEqual(refused("signedOut"));
    expect(await list("small")).toEqual([]);
  });
});

describe("when the disk or the database fails", () => {
  const unexpected = refused("unexpected", { reference: expect.any(String) });

  test("a file that the disk refuses leaves no row, neither while it is written nor when it takes its name", async () => {
    await rm(join(folder, "small"), { recursive: true });
    expect(await send()).toEqual(unexpected);
    await mkdir(join(folder, "small"));
    const uploadId = crypto.randomUUID();
    await mkdir(join(folder, `${who.userId}-${uploadId}.jpg`, "in the way"), { recursive: true });
    expect(await send(blue, uploadId)).toEqual(unexpected);
    expect(await rowsOf(who)).toEqual([]);
    expect((await list("small")).filter((name) => name.endsWith(".partial"))).toEqual([]);
    await rm(join(folder, `${who.userId}-${uploadId}.jpg`), { recursive: true });
    await add(blue, uploadId); // the telephone tries again
    await expectWhole(1);
  });

  test("a server that stopped before the commit has left two files without a row, and the same photo sent again has its row and its files", async () => {
    const uploadId = crypto.randomUUID();
    for (const path of [[], ["small"]]) await writeFile(join(folder, ...path, `${who.userId}-${uploadId}.jpg`), "of the other time");
    const id = await add(blue, uploadId);
    expect((await sharp((await seen(id))!).metadata()).format).toBe("jpeg");
    await expectWhole(1);
  });
});

describe("who looks", () => {
  test("is only the owner, also when somebody else is the administrator", async () => {
    const id = await add();
    for (const size of ["small", "large"] as const) {
      expect(await look(id, size)).toMatchObject({ ok: true });
      for (const by of [mario, await newPerson()]) expect(await look(id, size, { by })).toEqual(refused("notFound"));
    }
  });

  test("asks every time and downloads once, and the two sizes are two pictures", async () => {
    const id = await add();
    const { data } = (await look(id, "large")) as { data: Response };
    expect([data.status, data.headers.get("Content-Type"), data.headers.get("Cache-Control")]).toEqual([200, "image/jpeg", "private, no-cache"]);
    const known = data.headers.get("ETag")!;
    const again = (await look(id, "large", { known: `W/"other", ${known}` })) as { data: Response };
    expect([again.data.status, again.data.headers.get("ETag"), await again.data.text()]).toEqual([304, known, ""]);
    expect(((await look(id, "small", { known })) as { data: Response }).data.status).toBe(200);
  });

  test("finds the small one that somebody has deleted from the disk, made again", async () => {
    const id = await add(await plain(1000, 500).jpeg().toBuffer());
    const small = await seen(id, "small");
    await rm(join(folder, "small"), { recursive: true });
    await mkdir(join(folder, "small"));
    expect(await seen(id, "small")).toEqual(small);
    await expectWhole(1);
  });

  test("finds nothing without the large one, and the log says which photo it is", async () => {
    const id = await add();
    const [{ name }] = (await rowsOf(who)) as [{ id: string; name: string }];
    await rm(join(folder, name));
    expect(await look(id, "small")).toMatchObject({ ok: true });
    log.mockClear();
    expect(await look(id, "large")).toEqual(refused("notFound"));
    expect(log.mock.calls.map(([text]) => JSON.parse(text as string) as object)).toContainEqual(expect.objectContaining({ operation: "photos.picture", result: "a photo without its file", photoId: id }));
    await remove(id); // the person can take it away
    expect(await rowsOf(who)).toEqual([]);
  });
});

describe("a deleted photo", () => {
  test("goes away, waits among the deleted ones, and comes back as it was", async () => {
    const id = await add();
    const [before] = await rowsOf(who);
    const [large, small] = [await seen(id), await seen(id, "small")];
    const changeId = await remove(id);
    expect([await list(), await list("small"), await list("deleted", await today())]).toEqual([["deleted", "small"], [], [before!.name]]);
    expect(await look(id, "large")).toEqual(refused("notFound"));
    expect(await takeBack(changeId)).toEqual({ ok: true, data: { notes: [] }, changeId: null });
    expect(await rowsOf(who)).toEqual([before]);
    expect([await seen(id), await seen(id, "small")]).toEqual([large, small]);
  });

  test("of three, with three new ones after, comes back as the seventh", async () => {
    const ids = [];
    for (let i = 0; i < MAX_PHOTOS; i++) ids.push(await add());
    const changes = [];
    for (const id of ids.slice(0, 3)) changes.push(await remove(id));
    for (let i = 0; i < 3; i++) await add();
    expect(await takeBack(changes[1]!)).toMatchObject({ ok: true });
    const rows = await rowsOf(who);
    expect(rows).toHaveLength(7);
    for (const { id } of rows) expect(await seen(id)).not.toBeNull();
    expect((await send()).ok).toBe(false);
  });

  test("whose file has not moved yet comes back too, and the newest day counts", async () => {
    const id = await add();
    const [{ name }] = (await rowsOf(who)) as [{ id: string; name: string }];
    const changeId = await remove(id);
    await mkdir(join(folder, "deleted", "2020-01-31"));
    await writeFile(join(folder, "deleted", "2020-01-31", name), "of another time");
    await writeFile(join(folder, "deleted", "notes.txt"), "");
    expect(await takeBack(changeId)).toMatchObject({ ok: true });
    expect((await sharp((await seen(id))!).metadata()).format).toBe("jpeg");
    const again = await remove(id);
    await rename(join(folder, "deleted", await today(), name), join(folder, name));
    expect(await takeBack(again)).toMatchObject({ ok: true });
    expect(await seen(id)).not.toBeNull();
  });

  test("whose file is nowhere, or whose copies were joined to others by an import, cannot come back", async () => {
    const [id, other] = [await add(), await add()];
    const [changeId, second] = [await remove(id), await remove(other)];
    const [name] = (await list("deleted", await today()));
    await rm(join(folder, "deleted"), { recursive: true });
    expect(await takeBack(changeId)).toEqual(missing);
    expect(await rowsOf(who)).toEqual([]);
    await mkdir(join(folder, "deleted", await today()), { recursive: true });
    for (const one of [name!, `${who.userId}-x.jpg`]) await writeFile(join(folder, "deleted", await today(), one), blue);
    await asOwner(async (owner) => {
      await owner.query("DELETE FROM portfolio.movement WHERE holding_id = $1", [holdingId]);
      await owner.query("DELETE FROM portfolio.holding WHERE holding_id = $1", [holdingId]);
    });
    const answers = [await takeBack(changeId), await takeBack(second)];
    expect(answers).toEqual([missing, missing]);
    expect(await list("deleted", await today())).toHaveLength(2);
  });

  test("that was sent again before its undo is there once, with its file", async () => {
    const uploadId = crypto.randomUUID();
    const changeId = await remove(await add(blue, uploadId));
    const again = await add(blue, uploadId);
    expect(await takeBack(changeId)).toEqual({ ok: true, data: { notes: [] }, changeId: null });
    expect((await rowsOf(who)).map(({ id }) => id)).toEqual([again]);
    expect(await seen(again)).not.toBeNull();
  });

  test("keeps its file when the undo arrives between the commit and the move", async () => {
    for (let i = 0; i < 25; i++) {
      const id = await add();
      const press = call({ photoId: id });
      const removing = photos.remove(who, press);
      let back = await takeBack(press.changeId);
      while (!back.ok) back = await takeBack(press.changeId);
      done(await removing);
      expect(await seen(id)).not.toBeNull();
      expect((await list()).filter((name) => name.endsWith(".jpg"))).toHaveLength(1);
      await remove(id);
    }
  });

  test("of a kind that is sold is still in the page of the card, and can go away and come back", async () => {
    const { printingId } = await version("LOB-005", "first");
    const [one, two] = [await add(), await add()];
    done(await copies.remove(who, call({ holdingId, quantity: 1, kind: "sale" })));
    const past = async () => done(await cardPage.copies(who, { printingId })).data.past.map(({ photos }) => photos.map(({ photoId }) => photoId));
    expect(await past()).toEqual([[one, two]]);
    const changeId = await remove(one);
    expect(await past()).toEqual([[two]]);
    done(await takeBack(changeId));
    expect(await past()).toEqual([[one, two]]);
  });
});

test("the space has both sizes of every photo, and not the deleted ones", async () => {
  const space = async () => done(await photos.space(who, {})).data;
  expect(await space()).toEqual({ photos: 0, bytes: 0 });
  const [first] = [await add(await plain(1000, 700).jpeg().toBuffer()), await add()];
  let bytes = 0;
  for (const { name } of await rowsOf(who)) for (const path of [name, join("small", name)]) bytes += (await readFile(join(folder, path))).length;
  expect(await space()).toEqual({ photos: 2, bytes });
  const changeId = await remove(first!);
  const less = await space();
  expect([less.photos, less.bytes < bytes]).toEqual([1, true]);
  await takeBack(changeId);
  expect((await space()).photos).toBe(2);
});

test("random additions, deletions, undos and photos sent again: every row always has its file", async () => {
  for (let seed = 1; seed <= 4; seed++) {
    let x = seed * 7919 + 13;
    const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
    who = await newPerson();
    holdingId = await own(who, (await version("LOB-005", "first")).variantId);
    const uploads: string[] = [];
    const changes: string[] = [];
    for (let step = 0; step < 25; step++) {
      const rows = await rowsOf(who);
      const some = await Promise.all(Array.from({ length: 1 + below(3) }, async () => {
        const what = below(4);
        if (what === 0 && uploads.length > 0) return send(blue, uploads[below(uploads.length)]!);
        if (what <= 1) {
          uploads.push(crypto.randomUUID());
          return send(blue, uploads.at(-1)!);
        }
        if (what === 2 && rows.length > 0) {
          const press = call({ photoId: rows[below(rows.length)]!.id });
          changes.push(press.changeId);
          return photos.remove(who, press);
        }
        return changes.length > 0 ? takeBack(changes[below(changes.length)]!) : null;
      }));
      for (const answer of some) if (answer && !answer.ok) expect(["tooManyPhotos", "notFound", "alreadyUndone"], JSON.stringify(answer)).toContain(answer.error.code);
      for (const { id, name } of await rowsOf(who)) expect(await seen(id), `seed ${seed}, step ${step}: ${name}`).not.toBeNull();
    }
    expect((await list("small")).filter((name) => name.endsWith(".partial"))).toEqual([]);
  }
});
