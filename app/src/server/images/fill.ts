// The pictures of the owned cards, copied in the background, so a card is usually ready before somebody looks at it. What to copy is read each time and kept
// in no list: nothing is lost when the server stops, and a folder that was emptied fills again by itself.
import "server-only";
import { statfs } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { db, sql } from "../db.ts";
import { line, unexpected } from "../operation.ts";
import { copy, folder, isDone, pictureAt, visits } from "./pictures.ts";
import { isClosed } from "./sources.ts";

const EVERY = 10 * 60_000;
const DAY = 86_400_000;

// On `globalThis`: the timer of the start and the additions of the routes are in different bundles.
type Filling = { working: boolean; asked: boolean; failed: Map<string, { times: number; at: number }>; timer?: NodeJS.Timeout };
const kept = globalThis as typeof globalThis & { pictureFilling?: Filling };
const filling: Filling = (kept.pictureFilling ??= { working: false, asked: false, failed: new Map() });

/**
 * The addresses for the copies that somebody owns, the newest first, each one once. The language is the one of `ofCopy` (src/server/sql/printing.ts): of the
 * copy, of the interface of its owner, English.
 */
export async function ownedAddresses(): Promise<string[]> {
  const { rows } = await sql<{ address: string }>`
    SELECT face.address
      FROM portfolio.holding h JOIN portfolio.app_user u USING (user_id) JOIN catalog.printing_variant v USING (variant_id)
     CROSS JOIN LATERAL (
       SELECT coalesce(i.image_large_url, i.image_small_url) AS address FROM catalog.printing_i18n i
        WHERE i.printing_id = v.printing_id AND i.lang_code IN (h.lang_code, u.ui_lang, 'en') AND coalesce(i.image_large_url, i.image_small_url) IS NOT NULL
        ORDER BY array_position(ARRAY[h.lang_code, u.ui_lang, 'en'], i.lang_code) LIMIT 1) face
     CROSS JOIN LATERAL (SELECT max(m.created_at) AS at FROM portfolio.movement m WHERE m.holding_id = h.holding_id) last
     WHERE h.quantity > 0
     GROUP BY face.address ORDER BY max(last.at) DESC`.execute(db);
  return rows.map(({ address }) => address);
}

/** Under this the database and the photos need the space more than the pictures do. */
const hasSpace = async () => {
  const { bavail, blocks } = await statfs(folder());
  return bavail / blocks >= 0.1;
};

/** A picture that fails is tried once more, in the next round. Then it waits a day, or somebody who looks at it. */
function canTry(name: string, round: number): boolean {
  const failed = filling.failed.get(name);
  if (!failed) return true;
  if (failed.times < 2) return failed.at < round;
  if (Date.now() - failed.at < DAY) return false;
  return filling.failed.delete(name);
}

/** One picture at a time, one each second. When something is added meanwhile it reads the copies again, because the newest go first. */
async function round(did: { copied: number; failed: number }): Promise<"ok" | "noSpace"> {
  const start = Date.now();
  try {
    while (filling.asked) {
      filling.asked = false;
      for (const address of await ownedAddresses()) {
        if (filling.asked) break;
        const picture = pictureAt(address, "card");
        if (!picture || isClosed(picture.source) || !canTry(picture.name, start) || (await isDone(picture))) continue;
        while (visits.waiting > 0) await sleep(100);
        if (!(await hasSpace())) return "noSpace";
        const next = sleep(1000);
        const outcome = await copy(picture);
        if (outcome === "changed") did.copied++;
        if (outcome === "failed") {
          did.failed++;
          filling.failed.set(picture.name, { times: (filling.failed.get(picture.name)?.times ?? 0) + 1, at: Date.now() });
        }
        await next;
      }
    }
    return "ok";
  } finally {
    filling.working = false; // in the same moment in which the loop ends, or an addition right after it would find nobody at work
  }
}

/**
 * Copies the pictures of the owned cards that are not here yet. Call it after the commit of new copies, and do not wait for it: it goes on by itself, and what
 * it does is in the log.
 */
export function fillPictures(): void {
  filling.asked = true;
  if (filling.working) return;
  filling.working = true;
  const start = performance.now();
  const did = { copied: 0, failed: 0 };
  const about = () => ({ operation: "images.fill", user: null, ms: Math.round(performance.now() - start), ...did });
  void round(did)
    .then((result) => { if (result !== "ok" || did.copied + did.failed > 0) line({ ...about(), result }); })
    .catch((error: unknown) => unexpected(about(), error)); // the database is away, or the disk is broken: the next round tries again
}

/** From the start of the app on, now and every ten minutes. */
export function keepFilling() {
  filling.timer ??= setInterval(fillPictures, EVERY);
  fillPictures();
}
