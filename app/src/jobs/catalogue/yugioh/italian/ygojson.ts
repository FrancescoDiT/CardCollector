// The Italian names, dates and codes of the older sets, and the editions of every version, read once from YGOJSON (WU-09, steps 2 to 6).
import { sql, type Trx } from "@/server/db.ts";
import type { Context } from "../../../context.ts";
import { source } from "../../../http.ts";
import { reasonOf, recordEnded, refreshSearch, type Stats } from "../../../record.ts";
import { gameId, rowsOf } from "../../../sql.ts";
import { dayOf } from "../../values.ts";
import { writeItalianSets, writeRefs, type ItalianSet } from "../../write.ts";
import { slugOf } from "../names.ts";
import { leaveOut, listedPrintings, writeCodes, type Found, type LeftOut, type Printing } from "./write.ts";
import { readYgojson, type Ygojson, type YgojsonCard, type YgojsonSet } from "./ygojson-files.ts";

/** Their words for the rarities, needed only where one code has more of them. Star Pack VRAINS has both names for the last one, so there nothing fits alone. */
const RARITIES: Record<string, string[]> = {
  common: ["Common"], rare: ["Rare"], super: ["Super Rare"], ultra: ["Ultra Rare"], secret: ["Secret Rare"], ultimate: ["Ultimate Rare"], ghost: ["Ghost Rare"],
  starlight: ["Starlight Rare"], prismaticsecret: ["Prismatic Secret Rare"], platinumsecret: ["Platinum Secret Rare"], "25thsecret": ["Quarter Century Secret Rare"],
  collectors: ["Collector's Rare"], shatterfoil: ["Shatterfoil Rare"], mosaic: ["Mosaic Rare"], shortprint: ["Short Print"], pharaohs: ["Ultra Rare (Pharaoh's Rare)"],
  dtpc: ["Duel Terminal Normal Parallel Rare"], dtupr: ["Duel Terminal Ultra Parallel Rare"], starfoil: ["Starfoil Rare", "Starfoil"],
};
const EDITIONS: Record<string, string> = { "1st": "first", unlimited: "unlimited", limited: "limited" };

/** The first Italian sets follow the numbers of the European ones. */
const ENGLISH = ["eu", "en", "na"];
const placeOf = (locale: string) => (ENGLISH.includes(locale) ? ENGLISH.indexOf(locale) : ENGLISH.length);

/** Never made from the English one. A set without a prefix has the whole code in the suffix. */
const codeOf = (prefix: string | undefined, suffix: string | undefined) => (suffix ? (prefix ?? "") + suffix : null);

const nameOf = ({ externalIDs, name }: YgojsonSet) => externalIDs.yugipedia?.name ?? name.en ?? "";
const italianCode = ({ locales }: YgojsonSet, { suffix }: YgojsonCard) => codeOf(locales!.it!.prefix, suffix);
const italianLists = ({ contents }: YgojsonSet) => contents.filter(({ locales }) => locales?.includes("it"));

/** What the English versions of the set have, the European one first. `id` is of a card with one rarity, in every version. */
function englishRows({ locales = {}, contents }: YgojsonSet): { id: string; code: string; editions: string[]; place: number }[] {
  return contents
    .flatMap(({ locales: keys = [], editions = [], cards }) =>
      keys.filter((key) => locales[key]?.language === "en").flatMap((key) =>
        cards.flatMap(({ id, suffix }) => {
          const code = codeOf(locales[key]!.prefix, suffix);
          return code ? [{ id, code, editions, place: placeOf(key) }] : [];
        })))
    .sort((a, b) => a.place - b.place);
}

type Edited = Pick<Found, "printing"> & { editions: string[] };

/**
 * The files give all the rarities of a code the same editions, so the code alone finds its printings. YGOPRODeck has some cards in a set of their own, such as
 * Magic Ruler: then the code has to be of that set only, because a reissue can have the codes of the first one.
 */
function findEditions(set: YgojsonSet, setId: string | undefined, byCode: ReadonlyMap<string, Printing[]>): Edited[] {
  return englishRows(set).flatMap(({ code, editions }) => {
    const all = byCode.get(code) ?? [];
    const own = all.filter((one) => one.setId === setId);
    const isOfOneSet = new Set(all.map((one) => one.setId)).size === 1;
    return (own.length > 0 ? own : isOfOneSet ? all : []).map((printing) => ({ printing, editions }));
  });
}

function findCodes(set: YgojsonSet, printings: readonly Printing[], leftOut: LeftOut): (Found & Edited)[] {
  const found: (Found & Edited)[] = [];
  const byCode = Map.groupBy(printings, ({ code }) => code);
  const english = Map.groupBy(englishRows(set), ({ id }) => id);
  for (const { editions = [], cards } of italianLists(set)) {
    for (const card of cards) {
      const { id, rarity } = card;
      const code = italianCode(set, card);
      const codes = english.get(id)?.map((one) => one.code);
      const row = `${nameOf(set)}: ${code ?? codes?.[0] ?? id} ${rarity}`;
      const there = codes?.map((one) => byCode.get(one)).find((one) => one !== undefined);
      const [printing, ...others] = !there || there.length === 1 ? (there ?? []) : there.filter((one) => RARITIES[rarity]?.includes(one.rarity));
      if (!code) leaveOut(leftOut, "no Italian code", row);
      else if (!codes) leaveOut(leftOut, "not in an English version", row);
      else if (!there) leaveOut(leftOut, "the English code is not in the set", `${row} (${codes[0]})`);
      else if (!printing) leaveOut(leftOut, "no printing with that rarity", row);
      else if (others.length > 0) leaveOut(leftOut, "more than one printing", row);
      else found.push({ printing, code, row, editions });
    }
  }
  return found;
}

/** The version without an edition stays, because a copy of somebody can be on it. */
async function writeEditions(trx: Trx, found: readonly Edited[]): Promise<number> {
  const rows = found.flatMap(({ printing: { ids }, editions }) => ids.flatMap((id) => editions.map((edition) => ({ id, edition: EDITIONS[edition] ?? null }))));
  const { numAffectedRows } = await sql`
    INSERT INTO catalog.printing_variant (printing_id, edition)
    SELECT DISTINCT n.id, n.edition FROM ${rowsOf(rows, "id bigint, edition text")}
     WHERE n.edition IS NOT NULL AND NOT EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE (v.printing_id, v.finish, v.edition, v.detail, v.size) = (n.id, 'normal', n.edition, '', 'standard'))`.execute(trx);
  return Number(numAffectedRows ?? 0);
}

async function write(trx: Trx, { day, sets }: Ygojson, ofSets: Stats, ofCards: Stats): Promise<void> {
  const { rows } = await sql<{ slug: string; id: string; isLater: boolean }>`
    SELECT slug, set_id::text AS id, coalesce(released_on > ${day}::date, false) AS "isLater" FROM catalog.card_set WHERE game_id = ${gameId("yugioh")} AND region = 'intl'`.execute(trx);
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  // The name of the page tells apart the first set and its reissue, which have the same English name.
  const all = sets.map((set) => ({ set, saved: set.externalIDs.yugipedia && bySlug.get(slugOf(set.externalIDs.yugipedia.name)) }));
  const linked = all.filter(({ set }) => set.locales?.it);
  const known = linked.flatMap(({ set, saved }) => (saved ? [{ set, saved }] : []));
  await writeRefs(trx, "set", "ygojson", known.map(({ set, saved }) => ({ id: set.id, to: saved.id })));
  await writeRefs(trx, "set", "yugipedia", known.map(({ set, saved }) => ({ id: String(set.externalIDs.yugipedia!.id), to: saved.id })));
  const italian = known.flatMap(({ set: { name, locales }, saved }): ItalianSet[] => {
    const { prefix, date } = locales!.it!;
    // In three sets it is only the letters that the codes have in common, such as "STA" for STAS-IT001.
    return name.it ? [{ setId: saved.id, name: name.it, prefix: prefix?.includes("-") ? prefix : null, day: dayOf(date) }] : [];
  });
  Object.assign(ofSets, {
    italian_sets: linked.length, linked: known.length, written: await writeItalianSets(trx, italian),
    not_linked: linked.filter(({ saved }) => !saved).map(({ set }) => nameOf(set)), without_italian_name: known.filter(({ set }) => !set.name.it).map(({ set }) => nameOf(set)),
  });

  const printings = await listedPrintings(trx);
  const leftOut: LeftOut = {};
  // The list of a set that was not out yet can be incomplete, and a set with some codes would not be read from Yugipedia.
  const whole = known.filter(({ saved }) => !saved.isLater);
  const found = whole.flatMap(({ set, saved }) => findCodes(set, printings.get(saved.id) ?? [], leftOut));
  for (const { set, saved } of linked) {
    if (saved) continue;
    for (const card of italianLists(set).flatMap(({ cards }) => cards)) leaveOut(leftOut, "the set is not linked", `${nameOf(set)}: ${italianCode(set, card) ?? card.id} ${card.rarity}`);
  }
  const { printings: withCode, written } = await writeCodes(trx, found, leftOut);
  // Also of the sets that have no Italian version, and of those that were not out yet: what a list has is right, also when more cards come later.
  const byCode = Map.groupBy([...printings.values()].flat(), ({ code }) => code);
  const editions = [...found.filter(({ printing }) => withCode.has(printing)), ...all.flatMap(({ set, saved }) => findEditions(set, saved?.id, byCode))];
  Object.assign(ofCards, {
    rows_linked: found.length, printings: withCode.size, codes_written: written, editions_added: await writeEditions(trx, editions),
    not_out: known.filter(({ saved }) => saved.isLater).map(({ set }) => nameOf(set)), not_linked: leftOut,
  });
}

/** `import ygojson`. A person starts it, once. Its two rows are written at the end and already closed, because the service closes the ones that it finds open. */
export async function importYgojson(context: Context): Promise<void> {
  const { db, signal } = context;
  const [ofSets, ofCards]: Stats[] = [{}, {}];
  let version: string | undefined;
  const missing: string[] = [];
  try {
    const files = await readYgojson(source({ perSecond: 1, signal }));
    version = files.day;
    await db.transaction().execute((trx) => write(trx, files, ofSets!, ofCards!));
    await refreshSearch(context, { stats: ofCards!, partial: (reason) => void missing.push(reason) });
  } catch (error) {
    context.failed = true;
    const reason = reasonOf(error);
    for (const job of ["sets", "cards"] as const) await recordEnded(db, { job, source: "ygojson", version }, { status: "failed", error: reason });
    return;
  }
  await recordEnded(db, { job: "sets", source: "ygojson", version }, { status: "ok", error: null }, ofSets);
  await recordEnded(db, { job: "cards", source: "ygojson", version }, missing.length > 0 ? { status: "partial", error: missing.join("; ") } : { status: "ok", error: null }, ofCards);
}
