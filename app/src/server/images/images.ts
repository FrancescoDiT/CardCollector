import "server-only";
import * as contracts from "@/contracts/images.ts";
import { db } from "../db.ts";
import { defineFile, defineGuestFile } from "../operation.ts";
import { DOOR, doorAddress } from "./door.ts";
import { copy, pictureAt, show, type Picture } from "./pictures.ts";
import type { Size } from "./sizes.ts";

const WEEK = 604_800;

/** The answer of the three routes that show a picture. */
async function shown({ refuse, headers }: { refuse: (code: "notFound" | "sourceNotAnswering") => never; headers: Headers }, picture: Picture | null, size: Size): Promise<Response> {
  if (!picture) return refuse("notFound");
  const found = await show(picture, size, headers.get("if-none-match"));
  if (found === "none") return refuse("notFound");
  if (typeof found === "string") return refuse("sourceNotAnswering");
  // The browser asks nothing for a week, and then whether it has another version.
  const about = { "Cache-Control": `private, max-age=${WEEK}`, ETag: found.version };
  return found.bytes ? new Response(found.bytes, { headers: { ...about, "Content-Type": "image/webp" } }) : new Response(null, { status: 304, headers: about });
}

async function cardPicture({ printingId, lang }: { printingId: string; lang: string }): Promise<Picture | null> {
  const row = await db
    .selectFrom("catalog.printing_i18n")
    .select(({ fn }) => fn.coalesce("image_large_url", "image_small_url").as("address"))
    .where("printing_id", "=", printingId)
    .where("lang_code", "=", lang)
    .executeTakeFirst();
  return row?.address ? pictureAt(row.address, "card") : null;
}

export const card = defineFile(contracts.card, async (context, { size, ...one }) => shown(context, await cardPicture(one), size));

export const set = defineFile(contracts.set, async (context, { setId, kind }) => {
  const row = await db.selectFrom("catalog.card_set").select(kind === "symbol" ? "icon_url as address" : "logo_url as address").where("set_id", "=", setId).executeTakeFirst();
  return shown(context, row?.address ? pictureAt(row.address, kind) : null, kind);
});

export const door = defineGuestFile(contracts.door, async (context, { place }) => {
  const address = await doorAddress(DOOR[Number(place) - 1]!);
  return shown(context, address ? pictureAt(address, "card") : null, "medium");
});

export const readAgain = defineFile(contracts.readAgain, async ({ refuse }, one) => {
  const picture = await cardPicture(one);
  if (!picture) return refuse("notFound");
  const outcome = await copy(picture, true);
  if (outcome === "none") return refuse("notFound");
  return outcome === "same" || outcome === "changed" ? { changed: outcome === "changed" } : refuse("sourceNotAnswering");
});
