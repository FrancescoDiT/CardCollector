// The Italian names, dates and codes of the newer sets, read every week from Yugipedia (WU-09, steps 7 and 8).
import { sql, type Reader } from "@/server/db.ts";
import type { Context } from "../../../context.ts";
import { record, refreshSearch } from "../../../record.ts";
import { gameId } from "../../../sql.ts";
import { writeItalianSets, writeRefs } from "../../write.ts";
import { UNKNOWN } from "../names.ts";
import { leaveOut, listedPrintings, writeCodes, type Found, type LeftOut, type Printing } from "./write.ts";
import { italianOf, pagesOf, rowsOfList, yugipedia, type AskedSet, type ListRow, type SavedPages } from "./yugipedia-pages.ts";

/** The sets without any Italian code, and the ones that are not out or are out since less than six months and still have a printing without one: a list starts incomplete. */
async function setsToRead(db: Reader): Promise<AskedSet[]> {
  const { rows } = await sql<AskedSet>`
    SELECT s.set_id::text AS "setId", s.slug, s.name FROM catalog.card_set s
      LEFT JOIN LATERAL (SELECT count(i.printed_code) AS with_code, count(*) FILTER (WHERE i.printed_code IS NULL AND p.retired_on IS NULL) AS without
                           FROM catalog.printing p LEFT JOIN catalog.printing_i18n i ON i.printing_id = p.printing_id AND i.lang_code = 'it' WHERE p.set_id = s.set_id) c ON true
     WHERE s.game_id = ${gameId("yugioh")} AND s.region = 'intl' AND (c.with_code = 0 OR c.without > 0 AND (s.released_on IS NULL OR s.released_on > current_date - interval '6 months'))
     ORDER BY s.released_on DESC NULLS FIRST, s.slug`.execute(db);
  return rows;
}

/** The name of a page has no "#", and says when it is of a card and not of what the card shows. */
const nameOf = (card: string) => card.replace(/ \(card\)$|#/g, "").toLowerCase();

/** The list has no English code, so a printing is found by its card and rarity. */
function findPrinting({ card, rarity }: ListRow, byCard: ReadonlyMap<string, Printing[]>): Printing | string {
  const ofCard = byCard.get(nameOf(card));
  if (!ofCard) return "the card is not in the set";
  const same = ofCard.filter((one) => one.rarity.toLowerCase() === rarity.toLowerCase());
  // For a new set YGOPRODeck can have something else in the place of the rarity.
  const [printing, ...others] = same.length > 0 ? same : ofCard.filter((one) => one.rarity === UNKNOWN);
  if (!printing) return "no printing with that rarity";
  return others.length > 0 ? "more than one printing" : printing;
}

function findCodes({ name }: AskedSet, list: string, printings: readonly Printing[], leftOut: LeftOut): Found[] {
  const byCard = Map.groupBy(printings, ({ card }) => nameOf(card));
  return rowsOfList(list).flatMap((listed) => {
    const { code, card, rarity } = listed;
    if (code.includes("?")) return []; // not known yet
    const row = `${name}: ${code} ${card}, ${rarity}`;
    const printing = findPrinting(listed, byCard);
    if (typeof printing !== "string") return [{ printing, code, row }];
    leaveOut(leftOut, printing, row);
    return [];
  });
}

/** `run cards yugipedia`. The names and the dates come first, because a good row of the sets that starts later would hide that the codes have failed. */
export async function readYugipedia(context: Context): Promise<void> {
  const { db, signal } = context;
  let pages = new Map<AskedSet, SavedPages>();
  const { status } = await record(context, { job: "sets", source: "yugipedia" }, async ({ stats }) => {
    const from = yugipedia(signal);
    const sets = await setsToRead(db);
    const answer = await pagesOf(from, sets);
    pages = answer.pages;
    const found = [...pages].filter(([, { set }]) => set).map(([{ setId, name: english }, saved]) => ({ setId, english, id: String(saved.set!.id), hasList: saved.list !== null, ...italianOf(saved) }));
    const italian = found.flatMap(({ name, ...set }) => (name ? [{ ...set, name }] : []));
    await db.transaction().execute(async (trx) => {
      await writeRefs(trx, "set", "yugipedia", italian.map(({ id, setId }) => ({ id, to: setId })));
      stats.written = await writeItalianSets(trx, italian);
    });
    Object.assign(stats, { sets: sets.length, asked: answer.asked, italian: italian.length, without_italian_name: found.filter(({ name, hasList }) => !name && hasList).map(({ english }) => english) });
  });
  if (status === "failed") return;
  await record(context, { job: "cards", source: "yugipedia" }, async (run) => {
    const leftOut: LeftOut = {};
    const printings = await listedPrintings(db);
    const found = [...pages].flatMap(([set, { list }]) => findCodes(set, list?.text ?? "", printings.get(set.setId) ?? [], leftOut));
    const written = await db.transaction().execute((trx) => writeCodes(trx, found, leftOut));
    Object.assign(run.stats, { lists: [...pages.values()].filter(({ list }) => list).length, printings: written.printings.size, codes_written: written.written, not_linked: leftOut });
    await refreshSearch(context, run);
  });
}
