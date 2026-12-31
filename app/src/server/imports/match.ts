// Finds the cards of all the rows of a file together, with the same few queries for ten rows and for twenty thousand (WU-52, step 4).
// The code decides and the name confirms. A wrong card is worse than a missing one, so in doubt the person chooses.
import "server-only";
import type { z } from "zod";
import type { Version } from "@/contracts/cards-in-common.ts";
import type { Game } from "@/contracts/values.ts";
import { lettersOf, readLine } from "@/lib/quick-entry.ts";
import { distance, lookUp, type Lookup, type TypedCode } from "../catalogue/by-code.ts";
import { db, sql } from "../db.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import { LANGUAGES, GAMES, letters } from "./words.ts";
import type { Lang, Raw } from "./values.ts";

type GameCode = z.output<typeof Game>;

/** A card of the catalogue, with what the file can say about it. */
export type Card = {
  id: string;
  game: GameCode;
  setId: string;
  number: string;
  /** The source does not list it any more. */
  retired: boolean;
  /** Its names in every language, only their letters. */
  names: string[];
  rarity: string[];
  /** In the order of every screen, at least one. */
  versions: z.output<typeof Version>[];
};
export type Doubt = "many" | "conflict" | "code";
export type Found = {
  /** The ones that fit, the newest first. One without a doubt is the card of the row. In a conflict the ones of the code go before: a name can have more than anybody can choose from. */
  cards: Card[];
  doubt: Doubt | null;
  foundBy: "code" | "name" | null;
  /** The one that the code of a Yu-Gi-Oh! card says. */
  lang: Lang | null;
};

/** Keeps what passes, or everything when nothing does. */
function narrow<T>(all: T[], test: (one: T) => boolean): T[] {
  const kept = all.filter(test);
  return kept.length > 0 ? kept : all;
}

// ---------- the expansions ----------

type SetOfCards = {
  id: string;
  game: GameCode;
  code: string | null;
  /** Its code and its names in any language. A gallery, "LOR:TG", has also the ones of its expansion, because a list says "Lost Origin" and "TG01". */
  words: string[];
  /** The total that is printed after the slash. */
  total: number | null;
  /** What the Italian codes begin with, "LDD-I". */
  localCode: string | null;
  /** The Italian name, when the English one is different. */
  localName: string | null;
  /**
   * Its cards that the source has joined with others. Only Scryfall does it, and then all its ids lead to the other one (src/jobs/catalogue/merge.ts). What people
   * had has moved there too, so no row finds them.
   */
  joined: string[];
};

async function allSets(): Promise<SetOfCards[]> {
  const { rows } = await sql<SetOfCards>`
    SELECT s.set_id::text AS id, g.code AS game, s.code, s.card_count_official AS total, it.local_code AS "localCode", CASE WHEN it.name <> s.name THEN it.name END AS "localName", coalesce(j.joined, '{}') AS joined,
           array_remove(ARRAY[s.code, s.name, e.code, e.name] || ARRAY(SELECT i.name FROM catalog.card_set_i18n i WHERE i.set_id IN (s.set_id, e.set_id)), NULL) AS words
      FROM catalog.card_set s JOIN catalog.game g USING (game_id) LEFT JOIN catalog.card_set_i18n it ON it.set_id = s.set_id AND it.lang_code = 'it'
      LEFT JOIN catalog.card_set e ON e.set_id = s.parent_set_id AND s.code LIKE '%:%'
      LEFT JOIN (SELECT p.set_id, array_agg(p.printing_id::text) AS joined FROM catalog.printing p
                  WHERE p.retired_on IS NOT NULL AND NOT EXISTS (SELECT 1 FROM catalog.printing_ref ref WHERE ref.printing_id = p.printing_id) GROUP BY p.set_id) j
             ON j.set_id = s.set_id AND g.code = 'magic'`.execute(db);
  return rows;
}

const firstPart = (code: string) => code.split("-")[0]!;

/** The sets of each word that can name them. */
function byWords(sets: SetOfCards[]): ReadonlyMap<string, SetOfCards[]> {
  const known = new Map<string, Set<SetOfCards>>();
  for (const set of sets) {
    for (const word of [...set.words, ...(set.localCode ? [set.localCode, firstPart(set.localCode)] : [])].map(letters)) {
      if (word !== "") known.set(word, (known.get(word) ?? new Set()).add(set));
    }
  }
  return new Map([...known].map(([word, all]) => [word, [...all]]));
}

// ---------- what a row asks ----------

type Asked = {
  /** The game of the file. "none" is one that the app does not know, and then no card is looked for. */
  game: GameCode | "none" | null;
  /** Null when the file does not say a set, and empty when nobody has it. */
  sets: SetOfCards[] | null;
  /** Where the number is looked for first: the sets of the row, or the ones with the total of "199/165". */
  places: SetOfCards[];
  /** The number, or the code when there is no number. */
  typed: string | null;
  /** The number read after the Italian code of the sets of `places`. The others have it after their own. */
  italian: ReadonlyMap<SetOfCards, TypedCode>;
  /** The number and the code read as whole codes. */
  codes: TypedCode[];
};

/** "ldd" and "003" in one text, to find the answer of the lookup again. */
const keyOf = ({ set, number }: TypedCode) => `${set} ${number ?? ""}`.toLowerCase();

/**
 * The Italian edition of a Yu-Gi-Oh! set has numbers of its own. So after its code, or its name, a number of only digits is read right after the whole Italian
 * code: "LDD-I" with "003" is LDD-I003, another card than LOB-003. Null when the row does not speak of that edition.
 */
function italianCode({ code, localCode, localName }: SetOfCards, typed: string, said: ReadonlySet<string>, lang: Lang | null | undefined): TypedCode | null {
  if (localCode === null) return null;
  const first = firstPart(localCode);
  const isWhole = said.has(letters(localCode)) || (localName !== null && said.has(letters(localName)) && localCode.includes("-") && (lang === null || lang === "it"));
  if (isWhole) return { set: first, number: /^\d+$/.test(typed) ? localCode.slice(first.length + 1) + typed : typed };
  return first !== code && said.has(letters(first)) ? { set: first, number: typed } : null;
}

function askedBy(raw: Raw, known: ReadonlyMap<string, SetOfCards[]>, withTotal: ReadonlyMap<number, SetOfCards[]>): Asked {
  const game = raw.game === undefined ? null : (GAMES.get(letters(raw.game)) ?? "none");
  const named = [raw.set, raw.setName].flatMap((text) => (text === undefined ? [] : [(known.get(letters(text)) ?? []).filter((set) => game === null || set.game === game)]));
  const [one, two = one] = named;
  const both = one?.filter((set) => two!.includes(set));
  // When the two columns do not agree, the code is worth more than the name
  const sets = one === undefined ? null : both!.length > 0 ? both! : one.length > 0 ? one : two!;

  const typed = (raw.number ?? raw.code)?.replace(/\s*\/\s*/, "/").toLowerCase() ?? null;
  const total = /^[a-z]*\d+[a-z]*\/0*(\d+)$/.exec(typed ?? "")?.[1];
  const places = sets?.length ? sets : (withTotal.get(Number(total)) ?? []).filter((set) => game === null || set.game === game);

  const said = new Set([raw.set, raw.setName].map((text) => letters(text ?? "")).filter((word) => word !== ""));
  const lang = raw.language === undefined ? null : LANGUAGES.get(letters(raw.language));
  const italian = new Map(places.flatMap((set) => {
    const code = typed === null || typed.includes("-") ? null : italianCode(set, typed, said, lang);
    return code ? [[set, code] as const] : [];
  }));
  // Only digits and a total are not a code: they are in `places` already
  const codes = [raw.number, raw.code].flatMap((text) => {
    const code = text === undefined ? null : readLine(text.replace(/\s*\/\s*/, "/"), "").code;
    return code && !(code.number === null && /^[\d/]+$/.test(code.set)) ? [code] : [];
  });
  return { game, sets, places, typed, italian, codes };
}

// ---------- the queries ----------

/** "EN005" is "5". */
const digitsOf = (number: string) => /^[a-z]*0*(\d+)/.exec(number)?.[1] ?? null;
/** A number without its zeros in front and without its total: "TG01/TG30" is "tg 1". Null when it has another shape. */
function bareNumber(number: string): string | null {
  const [, before, digits, after] = /^([a-z]*)0*(\d+)([^\d/]*)(?:\/.*)?$/.exec(number) ?? [];
  return digits === undefined ? null : `${before} ${digits}${after}`;
}

/** The numbers of the sets that the file names. */
type Numbers = {
  /** By set and number, as the source writes it. */
  written: ReadonlyMap<string, string[]>;
  /** By set and number, without zeros. In Yu-Gi-Oh! by its digits, with what is printed after the dash. */
  bare: ReadonlyMap<string, { id: string; printed: string }[]>;
  setOf: ReadonlyMap<string, string>;
};

async function numbersIn(sets: ReadonlySet<SetOfCards>, joined: ReadonlySet<string>): Promise<Numbers> {
  const yugioh = new Set([...sets].filter(({ game }) => game === "yugioh").map(({ id }) => id));
  const { rows } = await sql<{ id: string; set: string; number: string }>`
    SELECT printing_id::text AS id, set_id::text AS set, lower(collector_number) AS number FROM catalog.printing WHERE set_id = ANY (${[...sets].map(({ id }) => id)}::bigint[])`.execute(db);
  const [written, bare] = [new Map<string, string[]>(), new Map<string, { id: string; printed: string }[]>()];
  const add = <T>(map: Map<string, T[]>, key: string, one: T) => void (map.get(key)?.push(one) ?? map.set(key, [one]));
  for (const { id, set, number } of rows) {
    if (joined.has(id)) continue;
    add(written, `${set} ${number}`, id);
    const printed = number.slice(number.indexOf("-") + 1);
    const key = yugioh.has(set) ? digitsOf(printed) : bareNumber(number);
    if (key !== null) add(bare, `${set} ${key}`, { id, printed });
  }
  return { written, bare, setOf: new Map(rows.map(({ id, set }) => [id, set])) };
}

/** The same as `letters` of words.ts. */
const sameLetters = (text: string) => sql`regexp_replace(catalog.plain(${sql.raw(text)}) COLLATE pg_c_utf8, '[^[:alnum:]]+', '', 'g')`;
type Named = { name: string; id: string; game: GameCode; setId: string };

/** The printings of the cards with these names in any language. The names have no index, so all of them are read once. */
async function cardsNamed(names: string[]): Promise<ReadonlyMap<string, Named[]>> {
  if (names.length === 0) return new Map();
  const { rows } = await sql<Named>`
    WITH wanted AS MATERIALIZED (SELECT w.name, ${sameLetters("w.name")} AS key FROM unnest(${names}::text[]) AS w (name)),
    found AS (
      SELECT w.name, c.card_id FROM wanted w JOIN catalog.card c ON ${sameLetters("c.name")} = w.key WHERE w.key <> ''
      UNION
      SELECT w.name, i.card_id FROM wanted w JOIN catalog.card_i18n i ON ${sameLetters("i.name")} = w.key WHERE w.key <> ''
    )
    SELECT f.name, p.printing_id::text AS id, g.code AS game, p.set_id::text AS "setId" FROM found f JOIN catalog.printing p USING (card_id) JOIN catalog.game g USING (game_id)`.execute(db);
  return Map.groupBy(rows, ({ name }) => name);
}

/** The cards with these ids, the newest first. Without a version nobody can have a card, so it is not there. */
async function cardsWith(ids: Iterable<string>): Promise<Card[]> {
  const { rows } = await sql<Card>`
    SELECT p.printing_id::text AS id, g.code AS game, p.set_id::text AS "setId", lower(p.collector_number) AS number, p.retired_on IS NOT NULL AS retired, v.versions,
           ARRAY(SELECT c.name UNION SELECT i.name FROM catalog.card_i18n i WHERE i.card_id = p.card_id
                  UNION SELECT i.printed_name FROM catalog.printing_i18n i WHERE i.printing_id = p.printing_id AND i.printed_name IS NOT NULL) AS names,
           array_remove(ARRAY[r.code, r.name], NULL) AS rarity
      FROM catalog.printing p JOIN catalog.game g USING (game_id) JOIN catalog.card c USING (card_id) JOIN catalog.card_set s USING (set_id) LEFT JOIN catalog.rarity r USING (rarity_id)
      JOIN LATERAL (SELECT jsonb_agg(${versionBrief("one")} ORDER BY ${versionOrder("one")}) AS versions FROM catalog.printing_variant one WHERE one.printing_id = p.printing_id) v ON v.versions IS NOT NULL
     WHERE p.printing_id = ANY (${[...ids]}::bigint[])
     ORDER BY coalesce(p.released_on, s.released_on) DESC NULLS LAST, s.name, catalog.sort_key(p.collector_number), p.printing_id`.execute(db);
  return rows.map((card) => ({ ...card, names: card.names.map(letters), rarity: card.rarity.map(letters) }));
}

// ---------- the answer ----------

/** The ids that a code has found, and the language that it says. */
type Hits = { ids: string[]; lang: Lang | null };
type Codes = ReadonlyMap<string, Lookup>;

/** The cards of a Yu-Gi-Oh! set with this number after its code: "005" in LOB is LOB-005 before LOB-EN005, with the rule of the typed codes. */
function closestIn(set: SetOfCards, typed: string, { bare }: Numbers): string[] {
  const near = (bare.get(`${set.id} ${digitsOf(typed)}`) ?? []).map(({ id, printed }) => ({ id, far: distance(typed, printed) ?? Infinity }));
  const best = Math.min(...near.map(({ far }) => far));
  return best === Infinity ? [] : near.filter(({ far }) => far === best).map(({ id }) => id);
}

/** The number among the cards of its sets, each game by itself. In Yu-Gi-Oh! a number is a whole code: the same text counts, or a number alone, read after the code of the set. */
function hitsInPlaces({ places, typed, italian }: Asked, numbers: Numbers, codes: Codes): Hits {
  if (typed === null) return { ids: [], lang: null };
  const [first] = italian.values();
  const ids = [...Map.groupBy(places, ({ game }) => game)].flatMap(([game, sets]) => {
    const same = sets.flatMap(({ id }) => numbers.written.get(`${id} ${typed}`) ?? []);
    if (same.length > 0) return same;
    if (game !== "yugioh") return sets.flatMap(({ id }) => numbers.bare.get(`${id} ${bareNumber(typed)}`)?.map((card) => card.id) ?? []);
    if (typed.includes("-")) return [];
    // Two sets can have the same Italian name, and the source has some cards of one in the other
    const inside = new Set(sets.map(({ id }) => id));
    return sets.flatMap((set) => {
      const code = italian.get(set);
      return code ? codes.get(keyOf(code))!.cards.map(({ printingId }) => printingId).filter((id) => inside.has(numbers.setOf.get(id)!)) : closestIn(set, typed, numbers);
    });
  });
  return { ids, lang: lettersOf(first?.number ?? typed.slice(typed.indexOf("-") + 1)).lang };
}

function hitsOf(asked: Asked, numbers: Numbers, codes: Codes): Hits {
  const inPlaces = hitsInPlaces(asked, numbers, codes);
  if (inPlaces.ids.length > 0) return inPlaces;
  const games = new Set(asked.sets?.map(({ game }) => game));
  for (const code of asked.codes) {
    const { cards, lang } = codes.get(keyOf(code))!;
    const ids = cards.filter(({ game }) => (asked.game === null || game === asked.game) && (games.size === 0 || games.has(game))).map(({ printingId }) => printingId);
    if (ids.length > 0) return { ids, lang };
  }
  return { ids: [], lang: null };
}

/** The first number of a text, with its letters: "LOB-005" and "MEW 005/165" are "5". In Yu-Gi-Oh! the letters are a language. */
function numberIn(text: string, game: GameCode): string {
  const [, before = "", digits = ""] = /^([a-z]*)0*(\d+)/.exec(text.split(/[-\s]/).at(-1)!) ?? [];
  return game === "yugioh" ? digits : before + digits;
}

function decide(raw: Raw, { sets, typed }: Asked, byCode: Card[], byName: Card[], lang: Lang | null): Found {
  const settle = (cards: Card[], foundBy: Found["foundBy"], doubt: Doubt | null): Found => {
    const rarity = letters(raw.rarity ?? "");
    const rare = rarity === "" ? cards : narrow(cards, (card) => card.rarity.includes(rarity));
    // The last rule: a withdrawn card fits only when nothing else does
    const fitting = narrow(rare, ({ retired }) => !retired);
    if (fitting.length === 0) return { cards: [], doubt: null, foundBy: null, lang: null };
    return { cards: fitting, foundBy, doubt: doubt ?? (fitting.length > 1 ? "many" : null), lang: fitting.every(({ game }) => game === "yugioh") ? lang : null };
  };

  if (byCode.length > 0) {
    const inSet = sets === null ? byCode : narrow(byCode, ({ setId }) => sets.some(({ id }) => id === setId));
    const name = letters(raw.name ?? "");
    const agree = name === "" ? inSet : inSet.filter(({ names }) => names.some((one) => one !== "" && (one.includes(name) || name.includes(one))));
    return agree.length > 0 ? settle(agree, "code", null) : settle([...inSet, ...byName.filter((card) => !inSet.includes(card))], null, "conflict");
  }
  if (typed === null) return settle(byName, "name", null);
  const sameNumber = byName.filter(({ number, game }) => numberIn(number, game) === numberIn(typed, game));
  return sameNumber.length > 0 ? settle(sameNumber, "name", null) : settle(byName, "name", "code");
}

/** The cards of each row, in the order of the rows. */
export async function findCards(rows: readonly Raw[]): Promise<Found[]> {
  const all = await allSets();
  const known = byWords(all);
  const joined = new Set(all.flatMap((set) => set.joined));
  const withTotal = Map.groupBy(all.filter(({ total }) => total !== null), ({ total }) => total!);
  const asked = rows.map((raw) => askedBy(raw, known, withTotal));
  const read = asked.filter(({ game }) => game !== "none");

  const wanted = new Map(read.flatMap(({ italian, codes }) => [...italian.values(), ...codes]).map((code) => [keyOf(code), code]));
  const names = new Set(rows.flatMap(({ name }, i) => (name === undefined || asked[i]!.game === "none" ? [] : [name])));
  const [numbers, answers, named] = await Promise.all([numbersIn(new Set(read.flatMap(({ places }) => places)), joined), lookUp([...wanted.values()]), cardsNamed([...names])]);
  const codes: Codes = new Map([...wanted.keys()].map((key, i) => [key, { ...answers[i]!, cards: answers[i]!.cards.filter(({ printingId }) => !joined.has(printingId)) }]));

  const found = asked.map((row, i) => {
    if (row.game === "none") return { ids: [], lang: null, named: [] };
    const hits = hitsOf(row, numbers, codes);
    const { name } = rows[i]!;
    // The same name in another set is another card
    const others = (name === undefined ? undefined : named.get(name))?.filter(({ id, game, setId }) => !joined.has(id) && (row.game === null || game === row.game) && (row.sets === null || row.sets.some((set) => set.id === setId))) ?? [];
    // When the name is of a card that the code has found, the others with it are not needed
    const ids = new Set(hits.ids);
    return { ...hits, named: others.some(({ id }) => ids.has(id)) ? [] : others.map(({ id }) => id) };
  });

  const cards = await cardsWith(new Set(found.flatMap(({ ids, named }) => [...ids, ...named])));
  const order = new Map(cards.map((card, i) => [card.id, i]));
  const cardsOf = (ids: string[]) => [...new Set(ids)].flatMap((id) => order.get(id) ?? []).sort((a, b) => a - b).map((i) => cards[i]!);
  return found.map(({ ids, named, lang }, i) => decide(rows[i]!, asked[i]!, cardsOf(ids), cardsOf(named), lang));
}
