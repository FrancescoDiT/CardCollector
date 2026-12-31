// The clean up: each line with a row or a file just before its limit and one just after, and what an undo can still need.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup } from "@/jobs/cleanup.ts";
import { alone } from "@/jobs/context.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import { remove as removePhoto } from "@/server/photos/photos.ts";
import * as places from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import { asOwner } from "../server/cards.ts";
import { call, done, gone, mario, own } from "../server/help.ts";
import { newPerson } from "./prices/people.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
const running = new AbortController().signal;
let photos = "";
beforeAll(async () => {
  process.env.DATA_DIR = await mkdtemp(join(tmpdir(), "photos-"));
  photos = join(process.env.DATA_DIR, "photos");
});
afterAll(() => rm(process.env.DATA_DIR!, { recursive: true }));
beforeEach(async () => {
  await rm(photos, { recursive: true, force: true });
  await mkdir(join(photos, "small"), { recursive: true });
});

type Ended = { status: string; error: string | null; stats: Record<string, number> };
async function clean(): Promise<Ended> {
  await alone(running, cleanup);
  return (await sql<Ended>`SELECT status, error, stats FROM ingest.sync_run WHERE job = 'cleanup' ORDER BY sync_run_id DESC LIMIT 1`.execute(db)).rows[0]!;
}
/** What is left of the rows that a test has made, by their names. */
const names = async (text: string, values: unknown[] = []) => (await asOwner((owner) => owner.query<{ name: string }>(text, values))).rows.map(({ name }) => name);
const run = (text: string, values: unknown[] = []) => asOwner((owner) => owner.query(text, values));

describe("changes", () => {
  /** A person whose changes were made, and undone, at these moments. */
  async function changes(rows: Record<string, [made: string, undone?: string]>) {
    const { userId } = await newPerson();
    for (const [name, [made, undone = "NULL"]] of Object.entries(rows)) {
      await run(`INSERT INTO portfolio.change (user_id, change_id, operation, made_at, undone_at) VALUES ($1, gen_random_uuid(), $2, ${made}, ${undone})`, [userId, name]);
    }
    return () => names("SELECT operation AS name FROM portfolio.change WHERE user_id = $1 ORDER BY made_at", [userId]);
  }

  test("go away when their undo has ended, at the end of the day after", async () => {
    const left = await changes({ old: ["current_date - 1 - interval '1 minute'"], yesterday: ["current_date - 1"], now: ["now()"] });
    expect((await clean()).stats.changes).toBeGreaterThanOrEqual(1);
    expect(await left()).toEqual(["yesterday", "now"]);
  });

  test("stay together with an older one that was undone after the first change that stays", async () => {
    const waits = await changes({ first: ["current_date - 5"], undone: ["current_date - 3", "current_date - interval '1 hour'"], third: ["current_date - 2"], stays: ["current_date - interval '2 hours'"] });
    const goes = await changes({ first: ["current_date - 5"], undone: ["current_date - 3", "current_date - interval '3 hours'"], third: ["current_date - 2"], stays: ["current_date - interval '2 hours'"] });
    const part = await changes({ first: ["current_date - 5"], undone: ["current_date - 4", "current_date - interval '80 hours'"], third: ["current_date - 3"], fourth: ["current_date - 2", "now()"], stays: ["current_date - 1"] });
    await clean();
    expect(await waits()).toEqual(["undone", "third", "stays"]);
    expect(await goes()).toEqual(["stays"]);
    expect(await part()).toEqual(["fourth", "stays"]);
  });

  /** A night: everything that was done moves back by a day, and the clean up runs. */
  async function night({ userId }: Viewer) {
    await run("UPDATE portfolio.change SET made_at = made_at - interval '1 day', undone_at = undone_at - interval '1 day' WHERE user_id = $1", [userId]);
    await clean();
  }
  const placeOf = async (holding: string) => (await sql<{ id: string | null }>`SELECT place_id::text AS id FROM portfolio.holding WHERE holding_id = ${holding}`.execute(db)).rows[0]!.id;
  async function withPlaces() {
    const who = await newPerson();
    const holdings: string[] = [];
    for (const variant of await names("SELECT variant_id::text AS name FROM catalog.printing_variant ORDER BY variant_id LIMIT 4")) holdings.push(await own(who, variant));
    const spots: string[] = [];
    for (const name of ["Box", "Binder", "Drawer"]) spots.push(done(await places.create(who, call({ name, kind: "box" }))).data.place.placeId);
    await run("DELETE FROM portfolio.change WHERE user_id = $1", [who.userId]);
    const put = async (placeId: string | null, ...cards: string[]) => done(await places.putAway(who, call({ holdingIds: cards, placeId, note: null }))).changeId!;
    return { who, holdings, spots, put, back: (changeId: string) => undo(who, call({ changeId })) };
  }

  test("what an undo reads is still there, also after some nights", async () => {
    const one = await withPlaces();
    const [box, binder] = one.spots as [string, string];
    const [card] = one.holdings as [string];
    const first = await one.put(box, card);
    await night(one.who);
    const second = await one.put(binder, card);
    done(await one.back(first));
    await night(one.who);
    done(await one.back(second));
    expect(await placeOf(card)).toBeNull(); // as at the start

    const two = await withPlaces();
    const [other] = two.holdings as [string];
    const undone = await two.put(two.spots[0]!, other);
    await two.put(two.spots[1]!, other);
    done(await two.back(undone));
    await night(two.who);
    const last = await two.put(two.spots[2]!, other);
    await night(two.who);
    done(await two.back(last));
    expect(await placeOf(other)).toBe(two.spots[1]);
  });

  test("random weeks end where they would without a clean up", async () => {
    for (let seed = 1; seed <= 25; seed++) {
      let x = seed * 7919 + 13;
      const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
      const { who, holdings, spots, put, back } = await withPlaces();
      const story: { id: string; to: string | null; cards: string[]; day: number; undone: boolean }[] = [];
      for (let day = 0; day < 6; day++) {
        for (let i = 0; i < 4; i++) {
          const open = story.filter((change) => !change.undone && day - change.day <= 1);
          const chosen = open[below(open.length + 2)];
          if (chosen) {
            done(await back(chosen.id));
            chosen.undone = true;
          } else {
            const to = [...spots, null][below(4)]!;
            const cards = holdings.filter(() => below(2) === 0);
            // a card that is already there is not in the change, so only the others count
            const moving = (await Promise.all(cards.map(async (card) => ((await placeOf(card)) === to ? [] : [card])))).flat();
            if (moving.length > 0) story.push({ id: await put(to, ...moving), to, cards: moving, day, undone: false });
          }
          for (const card of holdings) expect(await placeOf(card), `seed ${seed}, day ${day}`).toBe(story.findLast((change) => !change.undone && change.cards.includes(card))?.to ?? null);
        }
        await night(who);
      }
    }
  });
});

const session = (userId: string, token: string, until: string) =>
  run("INSERT INTO auth.session (token_hash, user_id, created_at, expires_at) VALUES (sha256($1::text::bytea), $2, now() - interval '1 day', now() + $3::interval)", [token, userId, until]);

test("sessions that have ended, and never one that is open", async () => {
  const { userId } = await newPerson();
  await session(userId, "ended", "-1 minute");
  await session(userId, "open", "1 minute");
  expect((await clean()).stats.sessions).toBe(1);
  expect(await names("SELECT 'open' AS name FROM auth.session WHERE user_id = $1 AND token_hash = sha256('open')", [userId])).toEqual(["open"]);
});

test("drafts after seven days, or the night after an import that left nothing out", async () => {
  async function draft(name: string, updated: string, imported: boolean, ...states: string[]) {
    const { userId } = await newPerson();
    await run(
      `WITH batch AS (INSERT INTO portfolio.import_batch (user_id) SELECT $1 WHERE $3 RETURNING import_batch_id),
            draft AS (INSERT INTO portfolio.import_draft (user_id, file_name, content, separator, has_header, fields, default_day, default_kind, default_currency, updated_at, import_batch_id)
                      SELECT $1, $2, '', ';', true, '{}', current_date, 'pack', 'EUR', ${updated}, (SELECT import_batch_id FROM batch) RETURNING import_draft_id)
       INSERT INTO portfolio.import_draft_row (import_draft_id, line, state, raw, problems, candidates, fitting, variant_id, lang_code, condition_code, quantity, occurred_on, kind)
       SELECT import_draft_id, n, state, '{}', '[]', '{}', 0, 1, 'it', 'NM', 1, current_date, 'pack' FROM draft, unnest($4::text[]) WITH ORDINALITY AS s (state, n)`,
      [userId, `trial ${name}`, imported, states]);
  }
  await draft("forgotten", "now() - interval '7 days 1 minute'", false, "ready");
  await draft("waiting", "now() - interval '7 days' + interval '1 minute'", false, "ready");
  await draft("imported", "current_date - interval '1 minute'", true, "ready", "ready");
  await draft("imported today", "current_date", true, "ready");
  await draft("left out", "current_date - interval '1 minute'", true, "ready", "missing");
  expect((await clean()).stats.drafts).toBe(2);
  expect(await names("SELECT file_name AS name FROM portfolio.import_draft WHERE file_name LIKE 'trial %' ORDER BY 1")).toEqual(["trial imported today", "trial left out", "trial waiting"]);
});

test("rows of the log without a source after ninety days, but not the last good one of each job", async () => {
  await run("TRUNCATE ingest.sync_run");
  const row = (job: string, days: number, status = "ok") => run(
    "INSERT INTO ingest.sync_run (job, source_id, status, source_version, started_at, finished_at) SELECT $1, CASE WHEN $1 = 'prices' THEN 1 END, $3, $2, t, t FROM (SELECT now() - $2::numeric * interval '1 day' AS t) d",
    [job, String(days), status]);
  await row("value", 91);
  await row("value", 90.01, "failed");
  await row("value", 89.99);
  await row("backup", 200);
  await row("backup", 100);
  await row("backup", 95, "failed");
  await row("alerts", 300, "failed");
  await row("prices", 400);
  expect((await clean()).stats.runs).toBe(3);
  expect(await names("SELECT job || ' ' || source_version AS name FROM ingest.sync_run WHERE source_version IS NOT NULL ORDER BY started_at")).toEqual(["prices 400", "alerts 300", "backup 100", "backup 95", "value 89.99"]);
});

describe("kinds of copy", () => {
  /** Without copies and without a history, as after the undo of an addition. */
  async function emptied(who: Viewer, code: string, rest = "") {
    const { rows: [row] } = await run(
      `INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code, place_note) SELECT $1, variant_id, 'fr', 'PO', ${rest || "NULL"} FROM catalog.printing_variant
        JOIN catalog.printing USING (printing_id) WHERE collector_number = $2 ORDER BY variant_id LIMIT 1 RETURNING holding_id::text AS id`, [who.userId, code]);
    return (row as { id: string }).id;
  }
  const isThere = async (id: string) => (await names("SELECT 'x' AS name FROM portfolio.holding WHERE holding_id = $1", [id])).length === 1;

  test("emptied by an undo, when the person has nothing left to undo", async () => {
    const who = await newPerson();
    const goes = await emptied(who, "LOB-001");
    const withNote = await emptied(who, "LOB-005", "'under the desk'");
    const withPhoto = await emptied(who, "MRD-005");
    await run("INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES ($1, $2)", [withPhoto, `${who.userId}-with-a-row.jpg`]);
    const sold = await own(who, (await names("SELECT variant_id::text AS name FROM catalog.printing_variant LIMIT 1"))[0]!, 1);
    await run("INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES ($1, -1, 'sale')", [sold]);
    const busy = await newPerson();
    const named = await emptied(busy, "LOB-001");
    await run("INSERT INTO portfolio.change (user_id, change_id, operation) VALUES ($1, gen_random_uuid(), 'copies.add')", [busy.userId]);
    await run("DELETE FROM portfolio.change WHERE user_id = $1", [gone.userId]);
    const ofGone = await emptied(gone, "LOB-001");
    expect((await clean()).stats.emptied).toBeGreaterThanOrEqual(2);
    expect(await Promise.all([goes, withNote, withPhoto, sold, named, ofGone].map(isThere))).toEqual([false, true, true, true, true, false]);
  });

  test("never meets an addition of the same card", async () => {
    const who = await newPerson();
    const holding = await emptied(who, "LOB-001");
    let cleaning: Promise<Ended> | undefined;
    await db.transaction().execute(async (trx) => {
      await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${who.userId} FOR NO KEY UPDATE`.execute(trx);
      cleaning = clean();
      await sql`SELECT pg_sleep(0.3)`.execute(trx);
      await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (${holding}, 1, 'pack')`.execute(trx);
    });
    expect((await cleaning)!.status).toBe("ok");
    expect(await isThere(holding)).toBe(true);
  });
});

describe("photos", () => {
  const today = async (daysAgo = 0) => (await names("SELECT (current_date - $1::int)::text AS name", [daysAgo]))[0]!;
  const file = (...path: string[]) => writeFile(join(photos, ...path), "a photo");
  /** All the files that are there now are a day old, and those that come after are not. */
  async function aDayLater(...last: string[]) {
    const { ctimeMs } = await stat(join(photos, ...last));
    await new Promise((later) => setTimeout(later, 40));
    const clock = vi.spyOn(Date, "now").mockReturnValue(ctimeMs + 86_400_000 + 20);
    return () => clock.mockRestore();
  }
  const withRow = async (name: string) => {
    const holding = await own(mario, (await names("SELECT variant_id::text AS name FROM catalog.printing_variant LIMIT 1"))[0]!, 1, { lang: "de" });
    await run("INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES ($1, $2) ON CONFLICT DO NOTHING", [holding, name]);
  };

  test("the deleted ones can come back until the end of the day after", async () => {
    for (const day of [await today(), await today(1), await today(2), "2020-01-31", "keep-this"]) await mkdir(join(photos, "deleted", day), { recursive: true });
    await file("deleted", await today(2), "1-a.jpg");
    await file("deleted", "2020-02-01"); // not a folder
    expect(await clean()).toMatchObject({ status: "ok", stats: { photoDays: 2 } });
    expect((await readdir(join(photos, "deleted"))).sort()).toEqual(["2020-02-01", await today(1), await today(), "keep-this"]);
  });

  test("a file without a row goes among the deleted ones after a day, and the small and the partial ones go away", async () => {
    await withRow("1-with-a-row.jpg");
    for (const name of ["1-with-a-row.jpg", "1-without.jpg", "999999-of-nobody.jpg", "notes.txt"]) await file(name);
    for (const name of ["1-with-a-row.jpg", "1-without.jpg", "1-half.jpg.partial"]) await file("small", name);
    const back = await aDayLater("small", "1-half.jpg.partial");
    for (const name of ["1-new.jpg", "small/1-new.jpg", "small/1-new.jpg.partial"]) await file(name);
    await utimes(join(photos, "1-new.jpg"), 0, 0); // a move leaves the old date of the content
    const ended = await clean();
    back();
    expect(ended).toMatchObject({ status: "ok", stats: { photos: 2 } });
    expect((await readdir(photos)).sort()).toEqual(["1-new.jpg", "1-with-a-row.jpg", "deleted", "notes.txt", "small"]);
    expect((await readdir(join(photos, "small"))).sort()).toEqual(["1-new.jpg", "1-new.jpg.partial", "1-with-a-row.jpg"]);
    expect((await readdir(join(photos, "deleted", await today()))).sort()).toEqual(["1-without.jpg", "999999-of-nobody.jpg"]);
  });

  test("more than twenty without a row: a person has to look, and nothing is moved", async () => {
    for (let i = 0; i < 21; i++) await file(`1-lost-${i}.jpg`);
    await file("small", "1-lost-0.jpg");
    const back = await aDayLater("small", "1-lost-0.jpg");
    await session(mario.userId, "late", "-1 minute");
    const ended = await clean();
    expect(ended).toMatchObject({ status: "failed", error: expect.stringContaining("21 photos have no row"), stats: { sessions: 1, photoDays: 0 } }); // the other lines did their work
    expect([(await readdir(photos)).length, (await readdir(join(photos, "small"))).length]).toEqual([22, 1]);
    await rm(join(photos, "1-lost-20.jpg"));
    expect(await clean()).toMatchObject({ status: "ok", stats: { photos: 20 } });
    back();
  });

  test("an undo at the same moment keeps its photo", async () => {
    for (let i = 0; i < 10; i++) {
      const name = `1-undone-${i}.jpg`;
      await file(name);
      const back = await aDayLater(name);
      let cleaning: Promise<Ended> | undefined;
      const holding = await own(mario, (await names("SELECT variant_id::text AS name FROM catalog.printing_variant LIMIT 1"))[0]!, 1, { lang: "es" });
      await db.transaction().execute(async (trx) => {
        await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = 1 FOR NO KEY UPDATE`.execute(trx);
        cleaning = clean();
        await sql`SELECT pg_sleep(${i * 0.02})`.execute(trx);
        await sql`INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES (${holding}, ${name})`.execute(trx);
      });
      expect((await cleaning)!.status).toBe("ok");
      back();
      expect(existsSync(join(photos, name))).toBe(true);
    }
  });

  test("the undo of a deletion whose file was never moved, at the same moment, keeps the photo", async () => {
    const holding = await own(mario, (await names("SELECT variant_id::text AS name FROM catalog.printing_variant LIMIT 1"))[0]!, 1, { lang: "fr" });
    for (let i = 0; i < 10; i++) {
      const name = `1-stopped-${i}.jpg`;
      await file(name);
      await run("INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES ($1, $2)", [holding, name]);
      const [photoId] = await names("SELECT photo_id::text AS name FROM portfolio.holding_photo WHERE file_name = $1", [name]);
      const { changeId } = done(await removePhoto(mario, call({ photoId: photoId! })));
      await rename(join(photos, "deleted", await today(), name), join(photos, name)); // the server stopped between the commit and the move
      const back = await aDayLater(name);
      const cleaning = clean();
      await new Promise((later) => setTimeout(later, i * 3));
      expect(await undo(mario, call({ changeId: changeId! }))).toMatchObject({ ok: true });
      expect((await cleaning).status).toBe("ok");
      back();
      expect(existsSync(join(photos, name))).toBe(true);
    }
  });
});

test("a line that fails says why, and does not stop the others", async () => {
  await rm(photos, { recursive: true });
  await session(mario.userId, "last", "-1 minute");
  expect(await clean()).toMatchObject({ status: "failed", error: expect.stringMatching(/^photos: ENOENT/), stats: { sessions: 1, photoDays: 0 } });
});
