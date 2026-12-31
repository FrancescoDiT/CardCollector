// The photos with real requests to the production build. The thread that opens a HEIC photo is there only when the build has put its file and its packages in the image (WU-46, step 10).
import sharp from "sharp";
import { HEIC, heicOfTwo } from "../server/photos.help.ts";
import { expect, test, type App } from "./app.ts";

/** The two people of the database have a session, whose token is their name. */
const by = (app: App, name: string | null, path: string, { body, ...headers }: { body?: Buffer; [header: string]: string | Buffer | undefined } = {}) => {
  const url = `http://127.0.0.1:${app.line.port}`;
  const about = { ...(name && { Cookie: `cardcollector-session=${name}` }), ...(body && { Origin: url }), ...(headers as Record<string, string>) };
  return fetch(`${url}/api/photos${path}`, { headers: about, ...(body && { method: "POST", body: new Uint8Array(body) }) });
};
const answerOf = async (response: Response) => ({ status: response.status, ...((await response.json()) as { ok: boolean; data: { photo: { photoId: string } }; error: { code: string } }) });

test("a photo of any kind arrives whole, and only its owner sees it", async ({ app }) => {
  const [holding] = await app.sql<{ id: string }>("SELECT min(holding_id)::text AS id FROM portfolio.holding JOIN portfolio.app_user USING (user_id) WHERE username = 'mario'");
  const add = (body: Buffer, headers = {}, name: string | null = "mario") => by(app, name, `?holdingId=${holding!.id}&uploadId=${crypto.randomUUID()}`, { body, ...headers }).then(answerOf);
  const blue = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#2f4d7d" } }).jpeg().toBuffer();
  // Nothing in it can be made smaller, and a photo that lost its end on the way would be refused
  const large = await sharp({ create: { width: 1840, height: 1840, channels: 3, background: "#777", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).png().toBuffer();
  expect(large.length).toBeGreaterThan(9.3 * 1024 * 1024);

  const saved = [];
  for (const body of [HEIC, large, blue, blue, blue]) {
    const { status, data } = await add(body);
    expect(status).toBe(200);
    saved.push(data.photo.photoId);
  }
  for (const id of saved) {
    for (const size of ["small", "large"]) {
      const answer = await by(app, "mario", `/${id}/${size}`);
      expect([answer.status, ...["content-type", "cache-control", "x-content-type-options"].map((name) => answer.headers.get(name))]).toEqual([200, "image/jpeg", "private, no-cache", "nosniff"]);
      expect((await sharp(await answer.arrayBuffer()).metadata()).format).toBe("jpeg");
      const again = await by(app, "mario", `/${id}/${size}`, { "If-None-Match": answer.headers.get("etag")! });
      expect([again.status, await again.text()]).toEqual([304, ""]);
    }
  }

  expect(await add(blue)).toMatchObject({ status: 409, error: { code: "tooManyPhotos" } }); // one was there before
  await app.sql("DELETE FROM portfolio.holding_photo WHERE photo_id = $1", [saved[4]]);
  expect(await add(Buffer.from("<svg/>"))).toMatchObject({ status: 415, error: { code: "notAPicture" } });
  expect(await add(heicOfTwo({ columns: 22, rows: 22, main: "first", cut: 400 }))).toMatchObject({ status: 415, error: { code: "notAPicture" } }); // the thread of the build has its limit too
  expect(await add(Buffer.alloc(10 * 1024 * 1024 + 1))).toMatchObject({ status: 413, error: { code: "fileTooLarge" } });
  expect(await add(blue, { Origin: "https://example.com" })).toMatchObject({ status: 403, error: { code: "wrongOrigin" } });
  expect(await add(blue, {}, null)).toMatchObject({ status: 401, error: { code: "signedOut" } });
  expect(await add(blue, {}, "anna")).toMatchObject({ status: 404, error: { code: "notFound" } });
  expect(await by(app, "mario", "?holdingId=1", { body: blue }).then(answerOf)).toMatchObject({ status: 400, error: { code: "invalidInput" } });

  expect((await by(app, "anna", `/${saved[0]}/small`)).status).toBe(404);
  expect((await by(app, null, `/${saved[0]}/small`)).status).toBe(401);
  for (const path of ["/abc/small", `/${saved[0]}/huge`]) expect((await by(app, "mario", path)).status).toBe(404);
});
