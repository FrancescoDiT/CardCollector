// Many random changes of three collections, of two custom sets, of new ones of both, of the places, and of the copies themselves. Some are taken back at once, and all the others at the end, in another order.
// Then everything is as at the start, or a note has said what is not. Answers with what is wrong, and with the story that leads there.
import * as real from "@/server/collections/collections.ts";
import type { Goal } from "@/server/collections/moves.ts";
import * as copies from "@/server/copies/copies.ts";
import * as sets from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import { ago, input } from "./copies.help.ts";
import { call, done, forget, newPerson, own } from "./help.ts";
import * as small from "./moves.help.ts";

type Photo = Awaited<ReturnType<typeof small.photo>> & Awaited<ReturnType<typeof small.binder>>;
type Answer = { ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string; details: unknown } };

const OF_PLACES = ["new place", "place", "place gone", "away"];

export async function randomMoves(seed: number, steps = 16): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
  const some = <T>(list: readonly T[], n: number): T[] => {
    const rest = [...list];
    return Array.from({ length: Math.min(n, rest.length) }, () => rest.splice(below(rest.length), 1)[0]!);
  };

  // In half of the stories each collection has its own cards, the new ones have the last part, and no copy goes away. So none is ever used elsewhere, and everything has
  // to come back.
  const shared = seed % 2 === 0;
  const who = await newPerson();
  const cards = (await small.versions(4, true)).flatMap((expansion, i) => (i < 2 ? expansion : expansion.slice(0, 3)));
  const records: (small.Version & { h: string; n: number; owner: number })[] = [];
  for (const [i, card] of cards.entries())
    for (const lang of i % 3 === 0 ? ["it", "en"] : ["it"]) {
      const n = 1 + below(3);
      records.push({ ...card, n, owner: i % 4, h: await own(who, card.v, n, { lang, daysAgo: 9 }) });
    }
  const collections: string[] = [];
  let stay = 3; // the first ones are never deleted, or the end could not be as the start
  for (const i of [0, 1, 2]) {
    const inside = some(records.filter(({ owner }) => owner === i), 4);
    const pockets = some([1, 2, 3, 4, 5, 6, 7, 8, 9, 11], 10);
    const kinds = [...new Set(inside.map(({ v }) => v))];
    const items = inside.map(({ h, v, n }) => ({ h, v, n: 1 + below(n), ...(below(2) === 0 && { pocket: pockets[kinds.indexOf(v)] }) }));
    collections.push(await small.collection(who, `K${i}`, small.NO_LIMITS, items));
  }
  const customSets = [await small.customSet(who, "one", some(cards, 7)), await small.customSet(who, "two", some(cards, 7))];
  const printings = [...new Set(cards.map(({ p }) => p))];
  const expansions = [...new Set(cards.map(({ set }) => set))];
  const [NAMES, SETS, PLACES] = [["K0", "K1", "New", "Old"], ["one", "two", "three", "four"], ["Box", "Shelf", "Drawer", "Case"]];
  for (const name of ["Box", "Shelf"]) done(await places.create(who, call({ name, kind: "box" })));

  const story: string[] = [];
  const problems: string[] = [];
  const photo = async (): Promise<Photo> => ({ ...(await small.photo(who)), ...(await small.binder(who)) });
  const free = async () => (await sql<{ h: string; n: number }>`SELECT holding_id::text AS h, quantity - allocated AS n FROM portfolio.holding WHERE user_id = ${who.userId} AND quantity > allocated`.execute(db)).rows;

  /** Whether a record can go in a collection: by its limits, and by the part of the cards that it has in this story. */
  async function fitsIn(i: number, lists: Photo["lists"]) {
    const { rows: [limits] } = await sql<Goal>`
      SELECT game_id::text AS game, followed_set_id::text AS set, custom_set_id::text AS custom FROM portfolio.collection WHERE collection_id = ${collections[i]!}`.execute(db);
    const { game, set, custom } = limits!;
    return (card: (typeof records)[number]) => (shared || card.owner === Math.min(i, 3))
      && (game === null || game === card.game) && (set === null || set === card.set) && (custom === null || lists[`${custom}/${card.p}`] !== undefined);
  }

  type Change = { changeId: string; what: string; story: string; place: string | null };
  /** One change by chance. Null when there was nothing to do, and for a deletion, that has no undo. */
  async function step(): Promise<Change | null> {
    const i = below(collections.length);
    const collection = collections[i]!;
    const state = await photo();
    const of = (part: Record<string, string>) => Object.entries(part).flatMap(([key, value]) => (key.startsWith(`${collection}/`) ? [[key.split("/")[1]!, value] as const] : []));
    const lists = customSets.filter((id) => Object.keys(state.lists).some((key) => key.startsWith(`${id}/`)));
    const goals = [null, null, ...expansions.map((setId) => ({ kind: "set" as const, setId })), ...[...lists, ...lists].map((customSetId) => ({ kind: "customSet" as const, customSetId }))];
    const what = pick([
      "put", "put", "put", "plus", "fill", "out", "out", "out", "move", "move", "order", "arrival", "choose", "choose", "choose", "fields", "fields", "new", "remove", "list", "list", "list", "new set", "delete",
      "new place", "place", "place gone", "away", "away", "away", "buy", "buy", "buy", ...(shared ? (["sell", "sell", "cancel", "cancel"] as const) : []),
    ] as const);
    let answer: Answer | null = null;
    let told = "";
    const spots = Object.keys(state.places);
    let place = spots.length > 0 ? pick(spots) : null;
    const placeName = pick(PLACES.filter((one) => !Object.values(state.places).some((there) => there.endsWith(` ${one}`))));
    if (what === "put" || what === "plus") {
      const there = await free();
      const fits = records.filter(await fitsIn(i, state.lists)).filter(({ h }) => there.some((one) => one.h === h));
      const chosen = some(fits, what === "plus" ? 1 : 1 + below(3)).map(({ h }) => ({ h, n: 1 + below(there.find((one) => one.h === h)!.n) }));
      told = JSON.stringify(chosen);
      if (chosen.length > 0) answer = await small.putIn(who, collection, chosen, what === "plus");
    } else if (what === "buy") {
      const card = pick(records);
      const lang = pick(["it", "en", "de"] as const);
      const collectionId = below(2) === 0 && (await fitsIn(i, state.lists))(card) ? collection : null;
      const bought = await copies.add(who, call(input(card.v, { lang, quantity: 1 + below(3), day: ago(below(6)), collectionId })));
      told = `v${card.v} ${lang}${collectionId ? "" : ", free"}`;
      if (bought.ok && !records.some(({ h }) => h === bought.data.holdingId)) records.push({ ...card, h: bought.data.holdingId, n: 1 });
      answer = bought;
    } else if (what === "sell") {
      const [holdingId, day] = [pick(records).h, ago(below(6))];
      const { available } = done(await copies.available(who, { holdingId, day })).data;
      told = `h${holdingId} on ${day}`;
      if (available > 0) answer = await copies.remove(who, call({ holdingId, quantity: 1 + below(available), kind: "sale", day }));
    } else if (what === "cancel") {
      const movementId = pick(Object.keys(state.movements));
      told = `m${movementId}`;
      answer = await copies.cancelMovement(who, call({ movementId }));
      if (!answer.ok && ["copiesAssigned", "leftLater"].includes(answer.error.code)) return null;
    } else if (what === "fill") {
      const { goal } = done(await real.one(who, { collectionId: collection })).data;
      if (shared && goal && goal.fillable > 0) answer = await real.fill(who, call({ collectionId: collection })); // it takes any free copy
    } else if (what === "out") {
      const chosen = some(of(state.copies), 1 + below(3)).map(([h, copies]) => ({ h, n: 1 + below(Number.parseInt(copies, 10)) }));
      told = JSON.stringify(chosen);
      if (chosen.length > 0) answer = await small.takeOut(who, collection, chosen);
    } else if (what === "move") {
      const pockets = of(state.pockets);
      if (pockets.length === 0) return null;
      const [card, from] = pick(pockets);
      const to = 1 + below(12);
      told = `v${card} from ${from} to ${to}`;
      if (Number(from) !== to) answer = await small.moveCard(who, collection, card, to);
    } else if (what === "order") {
      const order = pick(["value", "name", "number", "recent"] as const);
      told = order;
      answer = await real.keepOrder(who, call({ collectionId: collection, order }));
    } else if (what === "arrival") answer = await real.backToArrival(who, call({ collectionId: collection }));
    else if (what === "choose") {
      const goal = pick(goals);
      told = JSON.stringify(goal);
      answer = await small.choose(who, collection, goal);
    } else if (what === "fields") {
      const taken = Object.entries(state.fields).filter(([key]) => key.endsWith("/name") && !key.startsWith(`${collection}/`)).map(([, name]) => name);
      const name = pick(NAMES.filter((one) => !taken.includes(one)));
      const fields = {
        ...(name && below(2) === 0 && { name }), ...(below(2) === 0 && { hue: below(3) * 100 }), ...(below(2) === 0 && { description: pick(["", "a", "b"]) }),
        ...(below(2) === 0 && { placeId: pick([null, ...spots]) }),
      };
      told = JSON.stringify(fields);
      answer = await real.update(who, call({ collectionId: collection, ...fields }));
    } else if (what === "new") {
      const made = await real.create(who, call({ name: `N${story.length}`, description: "", hue: 10, takes: pick(goals) ?? { kind: "all" } }));
      if (made.ok) collections.push(made.data.collectionId);
      told = made.ok ? made.data.collectionId : "";
      answer = made;
    } else if (what === "remove") {
      if (i < stay) return null;
      collections.splice(i, 1);
      answer = await real.remove(who, call({ collectionId: collection }));
    } else if (what === "new set") {
      const made = await sets.create(who, call({ name: `S${story.length}`, description: "", cards: some(printings, 5) }));
      if (made.ok) customSets.push(made.data.customSetId);
      told = made.ok ? made.data.customSetId : "";
      answer = made;
    } else if (what === "new place") {
      if (!placeName) return null;
      const made = await places.create(who, call({ name: placeName, kind: pick(["box", "binder"] as const) }));
      if (made.ok) place = made.data.place.placeId;
      told = `${placeName} is l${place}`;
      answer = made;
    } else if (what === "away") {
      const [chosen, note] = [some(records, 1 + below(4)).map(({ h }) => h), pick([undefined, null, "a", "b"])];
      if (below(4) === 0) place = null;
      told = `${chosen.join()} to l${place}, ${note}`;
      answer = await places.putAway(who, call({ holdingIds: chosen, placeId: place, ...(note !== undefined && { note }) }));
    } else if (what === "place" || what === "place gone") {
      if (!place || (what === "place" && !placeName)) return null;
      told = `l${place}${what === "place" ? ` is ${placeName}` : ""}`;
      answer = what === "place" ? await places.update(who, call({ placeId: place, name: placeName!, kind: pick(["box", "binder"] as const) })) : await places.remove(who, call({ placeId: place }));
    } else if (lists.length > 0) {
      const customSet = pick(lists);
      const now = Object.entries(state.lists).filter(([key]) => key.startsWith(`${customSet}/`)).sort(([, a], [, b]) => Number(a) - Number(b)).map(([key]) => key.split("/")[1]!);
      const next = pick([now, now.toReversed(), some(now, Math.max(1, now.length - 2)), [...now, ...some(printings.filter((p) => !now.includes(p)), 2)]]);
      const name = pick(SETS.filter((one) => !Object.values(state.sets).some((set) => set.startsWith(`${one} `))));
      const texts = below(3) === 0 ? { ...(name && { name }), description: pick(["", "a", "b"]) } : {};
      told = `${customSet}: ${what === "list" ? `${next.join()} ${JSON.stringify(texts)}` : ""}`;
      answer = what === "delete" ? await sets.remove(who, call({ customSetId: customSet })) : await small.newList(who, customSet, next, texts);
    }
    if (!answer) return null;
    story.push(`${what} ${["list", "delete", "new", "new set", "sell", "cancel", ...OF_PLACES].includes(what) ? "" : `in ${collection}: `}${told}`);
    if (!answer.ok) problems.push(`${story.at(-1)}: ${JSON.stringify(answer.error)}`);
    return answer.ok && answer.changeId ? { changeId: answer.changeId, what, story: story.at(-1)!, place } : null;
  }

  /** Every version inside has its pocket. The other rules are of the database. */
  async function check() {
    const { rows } = await sql`SELECT collection_id, h.variant_id FROM portfolio.collection_item i JOIN portfolio.collection k USING (collection_id) JOIN portfolio.holding h USING (holding_id)
      WHERE k.user_id = ${who.userId} AND NOT EXISTS (SELECT 1 FROM portfolio.binder_pocket b WHERE b.collection_id = i.collection_id AND b.variant_id = h.variant_id)`.execute(db);
    if (rows.length > 0) problems.push(`${story.at(-1)}: without a pocket ${JSON.stringify(rows)}`);
  }
  function same(was: Photo, is: Photo, when: string, parts = ["limits", "copies", "pockets", "lists", "sets", "fields", "movements", "owned", "places", "spots"] as (keyof Photo)[]) {
    for (const part of parts)
      for (const key of new Set([...Object.keys(was[part]), ...Object.keys(is[part])]))
        if (was[part][key] !== is[part][key]) problems.push(`${when}: ${part} ${key} was ${was[part][key]} and is ${is[part][key]}`);
  }

  // What was there before the first change is made of changes too, and nobody takes them back.
  for (let i = 0; i < 6; i++) await step();
  const start = await photo();
  stay = collections.length;
  const changes: Change[] = [];
  for (let i = 0; i < steps && problems.length === 0; i++) {
    const before = below(3) === 0 ? await photo() : null;
    const change = await step();
    await check();
    if (!change) continue;
    if (!before) changes.push(change);
    else {
      const answer = await small.undo(who, call({ changeId: change.changeId }));
      if (change.what === "new") collections.pop();
      if (change.what === "new set") customSets.pop();
      story.push(`  and back at once: ${JSON.stringify(answer)}`);
      if (!answer.ok || answer.data.notes.length > 0) problems.push(story.at(-1)!);
      same(before, await photo(), "back at once");
    }
  }

  let renamed = false;
  let missing = 0; // the copies that the notes say are not back
  let exact = true;
  const neverMade = new Set<string | null>(); // the places whose creation was taken back
  for (let left = some(changes, changes.length); left.length > 0 && problems.length === 0; ) {
    const again: typeof left = []; // refused, because a later change of the same set, of a new collection or of the same copies, has to go back first
    for (const change of left) {
      const before = await photo();
      const answer = await small.undo(who, call({ changeId: change.changeId }));
      story.push(`undo of ${change.story}: ${JSON.stringify(answer.ok ? answer.data.notes : answer.error)}`);
      if (!answer.ok) {
        if (answer.error.code !== "undoRefused") problems.push(story.at(-1)!);
        // Nobody can take back what was done in a collection that is not there any more
        const { reason } = answer.error.details as { reason: string };
        if (reason !== "missing" || (change.what === "place" && !neverMade.has(change.place)) || ["list", "delete", "new set", "new place", "place gone", "buy", "sell", "cancel"].includes(change.what)) again.push(change);
        continue;
      }
      await check();
      if (change.what === "new place") neverMade.add(change.place);
      if (change.what === "fields" || OF_PLACES.includes(change.what)) same(before, await photo(), story.at(-1)!, ["limits", "copies", "pockets", "lists", "sets", "movements", "owned"]);
      for (const note of answer.data.notes) {
        if (note.kind === "renamed") renamed = true;
        if (note.kind === "copiesLeftOut" || note.kind === "copiesSentBack") missing += note.copies;
        // Copies that only the limits stop come back with the undo of the limits, unless another collection has used them meanwhile. What is used
        // elsewhere stays there.
        if (note.kind === "collectionsLeftOut" || (note.kind === "copiesLeftOut" && (note.because === "used" || shared))) exact = false;
      }
    }
    if (again.length === left.length) problems.push("some changes cannot be taken back any more");
    left = again;
  }
  const end = await photo();
  if (!renamed) same(start, end, "at the end", ["fields", "sets", "places"]);
  same(start, end, "at the end", ["movements", "owned", "spots"]);
  if (exact) same(start, end, "at the end", ["limits", "copies", "pockets", "lists"]);
  else {
    const copies = (photo: Photo, key: string) => Number.parseInt(photo.copies[key] ?? "0", 10);
    let fewer = 0;
    for (const key of new Set([...Object.keys(start.copies), ...Object.keys(end.copies)])) {
      const less = copies(start, key) - copies(end, key);
      if (less < 0) problems.push(`at the end: ${key} has ${-less} copies more than at the start`);
      fewer += Math.max(0, less);
    }
    if (fewer > missing) problems.push(`at the end: ${fewer} copies are missing, and the notes said ${missing}`);
  }
  await forget(who);
  return problems.length === 0 ? [] : [...problems, "", ...story];
}
