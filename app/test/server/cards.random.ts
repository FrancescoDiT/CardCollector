// Random cards and random filters of a person. Everything that the page shows is compared with a simple model, which looks at one row at a time, and the
// number beside a choice with the list that comes after it. Answers with what is wrong.
import type { z } from "zod";
import { activeFilters, FilterGroup, Filters, sameFilters, type Direction, type Sort } from "@/contracts/cards.ts";
import * as contracts from "@/contracts/cards.ts";
import { CardLanguage, Condition, PAGE_SIZE, type Game } from "@/contracts/values.ts";
import * as cards from "@/server/cards/cards.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { collection, place, rowsOf, type Row } from "./cards.help.ts";
import { call, done, newPerson, own } from "./help.ts";

type Scope = z.output<typeof Game> | null;
type View = { filters: Filters; game: Scope; sort: Sort; direction: Direction | null };

function dice(seed: number) {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
  const some = <T>(list: readonly T[], n: number): T[] => {
    const rest = [...list];
    return Array.from({ length: Math.min(n, rest.length) }, () => rest.splice(below(rest.length), 1)[0]!);
  };
  return { below, pick, some };
}
type Dice = ReturnType<typeof dice>;

// ---------- the person ----------

/** Kinds of copy of some cards, so many share a version or a printing, in four collections and three places. Some copies have left, and of some kinds none is there any more. */
async function randomPerson({ below, pick, some }: Dice, kinds: number): Promise<Viewer> {
  const who = await newPerson();
  const places = [await place(who, "Box"), await place(who, "Binder"), await place(who, "Shelf"), null];
  const versions = (await sql<{ id: string }>`SELECT variant_id::text AS id FROM catalog.printing_variant ORDER BY variant_id`.execute(db)).rows.map(({ id }) => id);
  const among = some(versions, Math.ceil(kinds / 2));
  const free = new Map<string, number>();
  for (let i = 0; i < kinds; i++) {
    const copies = 1 + below(4);
    const id = await own(who, pick(among), copies, { lang: pick(["it", "it", "en", "ja"]), condition: pick(["NM", "NM", "MT", "EX", "PO"]) });
    free.set(id, (free.get(id) ?? 0) + copies);
  }
  // Many came in at the same moment, as from a file.
  await sql`UPDATE portfolio.movement SET created_at = now() - movement_id % 5 * interval '1 day' WHERE holding_id = ANY (${[...free.keys()]}::bigint[])`.execute(db);
  for (const [id, copies] of free) {
    await sql`UPDATE portfolio.holding SET place_id = ${pick(places)} WHERE holding_id = ${id}`.execute(db);
    if (below(12) > 0) continue;
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (${id}, ${-copies}, 'sale')`.execute(db);
    free.delete(id);
  }
  for (const [i, at] of places.entries()) {
    const inside = some([...free.keys()].filter((id) => free.get(id)! > 0), kinds / 5).map((id): [string, number] => [id, 1 + below(free.get(id)!)]);
    for (const [id, copies] of inside) free.set(id, free.get(id)! - copies);
    await collection(who, `Collection ${i}`, inside, at);
  }
  return who;
}

// ---------- the filters ----------

const QUERIES = ["a", "drag", "mew", "char ex", "pikachu", "e a", "nobody has this"];

function randomView({ below, pick, some }: Dice, rows: Row[], { collections, places }: { collections: string[]; places: string[] }): View {
  const maybe = <T>(values: () => T, chance = 4): T | undefined => (below(chance) === 0 ? values() : undefined);
  const of = (values: (row: Row) => string | null) => some([...new Set(rows.flatMap((row) => values(row) ?? []))], 1 + below(5));
  return {
    filters: Filters.parse({
      query: maybe(() => pick(QUERIES)), sets: maybe(() => of(({ set }) => set)), collections: maybe(() => some(["none", ...collections], 1 + below(2)), 2), free: maybe(() => true),
      places: maybe(() => some(["none", ...places], 1 + below(2)), 2), languages: maybe(() => of(({ lang }) => lang)), rarities: maybe(() => of(({ rarity }) => rarity)),
      conditions: maybe(() => of(({ condition }) => condition)), finishes: maybe(() => of(({ finish }) => finish)),
    }),
    game: pick([null, null, "yugioh", "pokemon", "magic"]), sort: pick(contracts.Sort.options), direction: pick([null, "asc", "desc"]),
  };
}

// ---------- the model ----------

type Shown = Row & { copies: number };
const chosen = (values: readonly string[], value: string | null) => values.length === 0 || (value !== null && values.includes(value));

function passing(rows: Row[], { filters, game }: Pick<View, "filters" | "game">): Shown[] {
  const { query, sets, collections, free, places, languages, rarities, conditions, finishes } = filters;
  return rows.flatMap((row) => {
    const card = (!game || row.game === game) && query.split(" ").every((word) => row.words.includes(word)) && chosen(sets, row.set) && chosen(languages, row.lang) &&
      chosen(rarities, row.rarity) && chosen(conditions, row.condition) && chosen(finishes, row.finish) && (!free || (row.free > 0 && chosen(places, row.place)));
    const copies = row.parts.filter((part) => chosen(collections, part.collection) && chosen(places, part.place)).reduce((sum, part) => sum + part.copies, 0);
    return card && copies > 0 ? [{ ...row, copies }] : [];
  });
}
const cardsIn = (rows: { printing: string }[]) => new Set(rows.map(({ printing }) => printing)).size;
const sum = (rows: Shown[], of: (row: Shown) => number) => rows.reduce((all, row) => all + of(row), 0);

type Sorted = { id: string; name: string; released: string | null; set: string; number: string; added: number; cents: number | null; worth: number | null; quantity: number };
const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
/** Null is last in both directions. */
const nullsLast = (a: number | null, b: number | null, way: number) => (a === null || b === null ? Number(a === null) - Number(b === null) : way * (a - b));

function sorted<T extends Sorted>(rows: T[], { sort, direction }: View): T[] {
  const way = (direction ?? contracts.FIRST_DIRECTION[sort]) === "asc" ? 1 : -1;
  const first: Record<Sort, (a: T, b: T) => number> = {
    added: (a, b) => way * (a.added - b.added),
    value: (a, b) => nullsLast(a.worth, b.worth, way),
    price: (a, b) => nullsLast(a.cents, b.cents, way),
    name: (a, b) => way * compare(a.name, b.name),
    number: (a, b) => compare(b.released ?? "", a.released ?? "") || Number(a.set) - Number(b.set) || way * compare(a.number, b.number),
    quantity: (a, b) => way * (a.quantity - b.quantity),
  };
  return [...rows].sort((a, b) => first[sort](a, b) || compare(a.name, b.name) || Number(a.id) - Number(b.id));
}
const listed = (rows: Shown[], view: View) => sorted(rows.map((row) => ({ ...row, worth: row.cents === null ? null : row.cents * row.quantity })), view);

function pockets(rows: Shown[], view: View) {
  const quality = ({ condition }: Shown) => (Condition.options as readonly string[]).indexOf(condition);
  const best = (a: Shown, b: Shown) => b.copies - a.copies || quality(a) - quality(b) || Number(a.id) - Number(b.id);
  return sorted([...Map.groupBy(rows, ({ variant }) => variant)].map(([id, kinds]) => {
    const priced = kinds.filter(({ cents }) => cents !== null);
    const worth = priced.length > 0 ? sum(priced, ({ cents, copies }) => cents! * copies) : null;
    return { ...kinds.toSorted(best)[0]!, id, quantity: sum(kinds, ({ copies }) => copies), added: Math.max(...kinds.map(({ added }) => added)), worth };
  }), view);
}

// ---------- the comparison ----------

type Choice = [Partial<z.input<typeof Filters>>, cards: number];
/** What a person can choose in each filter, with the number beside it. */
function choicesOf({ sets, collections, places, languages, rarities, conditions, finishes }: z.output<typeof contracts.options.output>): Record<"aboutTheCard" | "aboutTheCopies", Choice[]> {
  return {
    aboutTheCard: [
      ...sets!.map(({ setId, cards }): Choice => [{ sets: [setId] }, cards]), ...languages!.map(({ lang, cards }): Choice => [{ languages: [lang] }, cards]),
      ...rarities!.map(({ rarityId, cards }): Choice => [{ rarities: [rarityId] }, cards]), ...conditions!.map(({ condition, cards }): Choice => [{ conditions: [condition] }, cards]),
      ...finishes!.map(({ finish, edition, cards }): Choice => [{ finishes: [`${finish}-${edition}`] }, cards]),
    ],
    aboutTheCopies: [
      [{ free: true }, collections!.free], [{ collections: ["none"] }, collections!.none],
      ...collections!.items.map(({ collectionId, cards }): Choice => [{ collections: [collectionId] }, cards]),
      [{ places: ["none"] }, places!.none], ...places!.items.map(({ placeId, cards }): Choice => [{ places: [placeId] }, cards]),
    ],
  };
}

const idsOf = async ({ userId }: Viewer, table: "collection" | "place") =>
  (await sql<{ id: string }>`SELECT ${sql.ref(`${table}_id`)}::text AS id FROM ${sql.table(`portfolio.${table}`)} WHERE user_id = ${userId}`.execute(db)).rows.map(({ id }) => id);

export async function randomFilters(seed: number, times: number, kinds = 130): Promise<string[]> {
  const chance = dice(seed);
  const who = await randomPerson(chance, kinds);
  const rows = await rowsOf(who);
  const mine = { collections: await idsOf(who, "collection"), places: await idsOf(who, "place") };
  const count = async (view: Pick<View, "filters" | "game">) => done(await cards.list(who, view)).data.summary.cards;

  const problems: string[] = [];
  const same = (what: string, is: unknown, should: unknown) => {
    if (JSON.stringify(is) !== JSON.stringify(should)) problems.push(`${what} is ${JSON.stringify(is)} and should be ${JSON.stringify(should)}`);
  };

  /** The list and the binder with all their pages, their totals, and what "Select all" takes. */
  async function checkPages(view: View, shown: Shown[]) {
    const [inList, inBinder] = [listed(shown, view), pockets(shown, view)];
    const first = done(await cards.list(who, view)).data;
    const items = [...first.items];
    for (let page = 2; page <= first.pages; page++) items.push(...done(await cards.list(who, { ...view, page })).data.items);
    same("list", items.map(({ holdingId, copies, free }) => [holdingId, copies, free]), inList.map(({ id, quantity, free }) => [id, quantity, free]));
    same("total", [first.total, first.pages], [shown.length, Math.max(1, Math.ceil(shown.length / PAGE_SIZE))]);
    const [priced, unpriced] = [shown.filter(({ cents }) => cents !== null), shown.filter(({ cents }) => cents === null)].map((some) => sum(some, ({ copies }) => copies));
    const { cards: different, copies, owned, value } = first.summary;
    same("summary", [different, copies, owned], [cardsIn(shown), sum(shown, ({ copies }) => copies), sum(shown, ({ quantity }) => quantity)]);
    same("value", [value.value, value.priced, value.unpriced], [(sum(shown, ({ cents, copies }) => (cents ?? 0) * copies) / 100).toFixed(2), priced, unpriced]);

    const sheets = [];
    for (let from = 1, pages = 1; from <= pages; from += 8) {
      const { data } = done(await cards.binder(who, { ...view, from, pages: 8 }));
      pages = data.pages;
      sheets.push(...data.sheets);
      same("binder", [data.pockets, data.pages, data.summary], [inBinder.length, Math.max(1, Math.ceil(inBinder.length / 9)), first.summary]);
    }
    same("sheets", sheets.map(({ page }) => page), Array.from({ length: Math.ceil(inBinder.length / 9) }, (_, at) => at + 1));
    same("pockets", sheets.flatMap((sheet) => sheet.pockets.map(({ version, lang, copies }) => [version.variantId, lang, copies])),
      inBinder.map(({ id, lang, quantity }) => [id, lang, quantity]));

    same("ids", done(await cards.ids(who, view)).data, { holdingIds: inList.map(({ id }) => id), total: shown.length });
    const { data: bar } = done(await cards.selection(who, { filters: view.filters, game: view.game, holdingIds: rows.map(({ id }) => id) }));
    same("hidden", [bar.rows, bar.hidden], [rows.length, rows.length - shown.length]);
    return first.empty;
  }

  const saved: { filters: Filters; cards: number }[] = [];
  for (let i = 0; i < times && problems.length === 0; i++) {
    const view = randomView(chance, rows, mine);
    const { filters, game } = view;
    const shown = passing(rows, view);
    const empty = await checkPages(view, shown);

    // The number beside ten choices, against the list with each of them.
    const { data: options } = done(await cards.options(who, { filters, game, groups: [...FilterGroup.options] }));
    const { aboutTheCard, aboutTheCopies } = choicesOf(options);
    for (const [choice, cards] of [...chance.some(aboutTheCard, 5), ...chance.some(aboutTheCopies, 5)]) {
      same(JSON.stringify(choice), cards, await count({ filters: Filters.parse({ ...filters, ...choice }), game }));
    }

    const here = rows.filter((row) => !game || row.game === game);
    same("languages", options.languages!.map(({ lang }) => lang), CardLanguage.options.filter((lang) => here.some((row) => row.lang === lang)));
    if (shown.length > 0) same("empty", empty, null);
    else if (here.length === 0) same("empty", empty, { why: "noCardsInGame" });
    else {
      const without = [];
      for (const filter of activeFilters(filters)) without.push({ filter, cards: await count({ filters: Filters.parse({ ...filters, [filter]: undefined }), game }) });
      same("empty", empty, { why: "filters", without: without.filter(({ cards }) => cards > 0), everywhere: await count({ filters, game: null }) });
    }

    if (activeFilters(filters).length > 0 && saved.length < contracts.MAX_SAVED) {
      done(await cards.saveFilter(who, call({ name: `Filter ${i}`, filters })));
      saved.push({ filters, cards: cardsIn(passing(rows, { filters, game: "pokemon" })) });
    }
    if (problems.length > 0) problems.unshift(`seed ${seed}, filter ${i}: ${JSON.stringify(view)}`);
  }
  const { savedFilters } = done(await cards.savedFilters(who, { game: "pokemon" })).data;
  same("the numbers of the saved filters", savedFilters.map(({ cards }) => cards), saved.map(({ cards }) => cards));
  same("the saved filters", savedFilters.filter(({ filters }, i) => !sameFilters(filters, saved[i]!.filters)), []);
  return problems;
}
