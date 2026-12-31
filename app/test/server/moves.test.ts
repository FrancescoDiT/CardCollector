// The undo of what moves in the collections. Each story of the two tables is the shortest one that shows a rule of WU-47, step 10, or of WU-48, steps 5 and 7.
import { beforeAll, describe, expect, test, vi } from "vitest";
import type { Goal } from "@/server/collections/moves.ts";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { call, done, forget, newPerson, own } from "./help.ts";
import * as small from "./moves.help.ts";
import { randomMoves } from "./moves.random.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

/** Island and Forest are of one expansion of Magic, Bolt of another one, Pikachu of Pokémon. */
let cards: Record<string, small.Version>;
beforeAll(async () => {
  const [[island, forest], [bolt], [pikachu]] = await small.versions(2);
  cards = { Island: island!, Forest: forest!, Bolt: bolt!, Pikachu: pikachu! };
});

// ---------- how a story is written ----------

type World = { who: Viewer; K: string; K2: string; S: string; h: (card: string) => Promise<string>; goal: (takes: string) => Goal };
type Step = (world: World) => Promise<{ ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string } }>;
/** The state of K in words: "all: 1 Island x2, 2 Forest" is "takes every card, two copies of Island in pocket 1, Forest in pocket 2". Without a language a copy is Italian. */
type State = string;
/** K at the start, in the order in which the copies came in, and what is in the custom set S. `owned`: when the person has more copies than those inside. */
type Start = { K: State; S?: string; owned?: Record<string, number> };
/** Each change with what K is after it. A number is the undo of that change, and in brackets there is what its notes say. */
type Story = [Start, [Step | number, State][]];

const cardOf = (text: string) => cards[text.split(" ")[0]!]!;
const out = (card: string, n?: number): Step => async ({ who, K, h }) => small.takeOut(who, K, [{ h: await h(card), n }]);
const outTogether = (...names: string[]): Step => async ({ who, K, h }) => small.takeOut(who, K, await Promise.all(names.map(async (card) => ({ h: await h(card) }))));
const put = (card: string, counter = false): Step => async ({ who, K, h }) => small.putIn(who, K, [{ h: await h(card), n: 1 }], counter);
const plus = (card: string) => put(card, true);
const putElsewhere = (card: string): Step => async ({ who, K2, h }) => small.putIn(who, K2, [{ h: await h(card), n: 1 }]);
const move = (card: string, to: number): Step => ({ who, K }) => small.moveCard(who, K, cardOf(card).v, to);
/** What K takes from now on: "expansion" (the one of Island), "other expansion" (the one of Bolt), "S". Without a set it is "all" after S, and "magic" after an expansion. */
const takes = (what: string): Step => ({ who, K, goal }) => {
  const { set, custom } = goal(what);
  return small.choose(who, K, set ? { kind: "set", setId: set } : custom ? { kind: "customSet", customSetId: custom } : null);
};
const list = (...names: string[]): Step => ({ who, S }) => small.newList(who, S, names.map((name) => cardOf(name).p));
const deleted: Step = ({ who, S }) => customSets.remove(who, call({ customSetId: S }));

async function make({ K, S = "", owned = {} }: Start): Promise<World> {
  const who = await newPerson();
  const S1 = await small.customSet(who, "S", S.split(", ").filter(Boolean).map(cardOf));
  const goal = (what: string): Goal => {
    const { set, game } = cardOf(what === "other expansion" ? "Bolt" : "Island");
    if (what === "S") return { ...small.NO_LIMITS, custom: S1 };
    return what === "all" ? small.NO_LIMITS : { game, set: what === "magic" ? null : set, custom: null };
  };
  const [what, inside] = K.split(": ") as [string, string];
  const records = new Map<string, Promise<string>>();
  const h = (card: string) => {
    if (!records.has(card)) records.set(card, own(who, cardOf(card).v, owned[card] ?? 1, { lang: card.split(" ")[1] }));
    return records.get(card)!;
  };
  const items = [];
  for (const [, pocket, card, n = "1"] of inside.matchAll(/(\d+) (\w+(?: en)?)(?: x(\d+))?/g)) {
    owned[card!] = Math.max(owned[card!] ?? 0, Number(n));
    items.push({ h: await h(card!), v: cardOf(card!).v, n: Number(n), pocket: Number(pocket) });
  }
  return { who, S: S1, h, goal, K: await small.collection(who, "K", goal(what), items), K2: await small.collection(who, "K2", small.NO_LIMITS, []) };
}

async function stateOf({ K, goal }: World): Promise<State> {
  const { rows: [limits] } = await sql<Goal>`SELECT game_id::text AS game, followed_set_id::text AS set, custom_set_id::text AS custom FROM portfolio.collection WHERE collection_id = ${K}`.execute(db);
  const what = ["all", "magic", "expansion", "other expansion", "S"].find((one) => JSON.stringify(goal(one)) === JSON.stringify(limits));
  const { rows } = await sql<{ v: string; lang: string; n: number; pocket: number }>`
    SELECT h.variant_id::text AS v, h.lang_code AS lang, i.quantity AS n, (b.page - 1) * 9 + b.pocket AS pocket
      FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) JOIN portfolio.binder_pocket b USING (collection_id, variant_id)
     WHERE i.collection_id = ${K} ORDER BY pocket, i.added_at`.execute(db);
  const name = (v: string) => Object.entries(cards).find(([, card]) => card.v === v)![0];
  return `${what}: ${rows.map(({ v, lang, n, pocket }) => `${pocket} ${name(v)}${lang === "it" ? "" : ` ${lang}`}${n > 1 ? ` x${n}` : ""}`).join(", ") || "nothing"}`;
}
type Note = { kind: string; copies?: number; because?: string };
const said = (notes: Note[]) => (notes.length === 0 ? "" : ` (${notes.map(({ kind, copies, because }) => [because ?? kind, copies].filter(Boolean).join(" ")).join(", ")})`);

/** Plays a story, then takes back all the changes that are left, from the last one. Everything has to be as at the start, or a note has said what is not. */
async function play([start, lines]: Story) {
  const world = await make(start);
  const first = await small.photo(world.who);
  const changes: { id: string; undone: boolean }[] = [];
  const notes: Note[] = [];
  const takeBack = async (change: (typeof changes)[number]) => {
    const answer = await small.undo(world.who, call({ changeId: change.id }));
    if (!answer.ok) return `refused, ${(answer.error.details as { reason?: string }).reason ?? answer.error.code}`;
    change.undone = true;
    notes.push(...answer.data.notes);
    return `${await stateOf(world)}${said(answer.data.notes)}`;
  };
  const told: State[] = [];
  for (const [step] of lines) {
    if (typeof step === "number") told.push(await takeBack(changes[step - 1]!));
    else {
      changes.push({ id: done(await step(world)).changeId!, undone: false });
      told.push(await stateOf(world));
    }
  }
  expect(told).toEqual(lines.map(([, state]) => state));
  for (const change of changes.toReversed()) if (!change.undone) await takeBack(change);
  if (!notes.some(({ kind, because }) => because === "used" || kind === "collectionsLeftOut")) expect(await small.photo(world.who)).toEqual(first);
  await forget(world.who);
}

// ---------- the stories ----------

const COLLECTIONS: Record<string, Story> = {
  "own pocket": [{ K: "all: 1 Island x2, 2 Forest" }, [
    [out("Island", 1), "all: 1 Island, 2 Forest"],
    [out("Island"), "all: 2 Forest"],
    [1, "all: 1 Island, 2 Forest"],
  ]],
  "the last copies that came in are the first to leave": [{ K: "all: nothing", owned: { Island: 2 } }, [
    [put("Island"), "all: 1 Island"],
    [put("Island"), "all: 1 Island x2"],
    [out("Island", 1), "all: 1 Island"],
    [2, "all: 1 Island"],
    [1, "all: nothing"],
  ]],
  "a removal taken back when a new copy has come in meanwhile": [{ K: "all: 1 Island, 2 Forest", owned: { Island: 2 } }, [
    [out("Island"), "all: 2 Forest"],
    [put("Island"), "all: 2 Forest, 3 Island"],
    [1, "all: 1 Island x2, 2 Forest"],
    [2, "all: 1 Island, 2 Forest"],
  ]],
  "two cards for one pocket: who is there stays": [{ K: "all: 1 Island, 2 Forest, 3 Pikachu" }, [
    [out("Island"), "all: 2 Forest, 3 Pikachu"],
    [move("Forest", 1), "all: 1 Forest, 3 Pikachu"],
    [out("Forest"), "all: 3 Pikachu"],
    [1, "all: 1 Island, 3 Pikachu"],
    [3, "all: 1 Island, 3 Pikachu, 4 Forest (pocketTaken 1)"],
    [2, "all: 1 Island, 2 Forest, 3 Pikachu"],
  ]],
  "a new card does not go where an undone change had moved it": [{ K: "all: 1 Forest, 2 Pikachu" }, [
    [put("Island"), "all: 1 Forest, 2 Pikachu, 3 Island"],
    [move("Island", 6), "all: 1 Forest, 2 Pikachu, 6 Island"],
    [1, "all: 1 Forest, 2 Pikachu"],
    [put("Island"), "all: 1 Forest, 2 Pikachu, 3 Island"],
    [move("Forest", 5), "all: 2 Pikachu, 3 Island, 5 Forest"],
    [out("Pikachu"), "all: 3 Island, 5 Forest"],
    [4, "all: 1 Forest, 3 Island"],
  ]],
  "a mistake corrected with the plus of the counter": [{ K: "all: 1 Island", owned: { Island: 2 } }, [
    [out("Island"), "all: nothing"],
    [plus("Island"), "all: 1 Island"],
    [1, "all: 1 Island"],
    [2, "all: 1 Island"],
  ]],
  "the pocket of a version that only an undo has emptied": [{ K: "all: 1 Island, 2 Forest" }, [
    [put("Island en"), "all: 1 Island, 1 Island en, 2 Forest"],
    [out("Island"), "all: 1 Island en, 2 Forest"],
    [1, "all: 2 Forest"],
    [2, "all: 1 Island, 2 Forest"],
  ]],
  "a copy that would never have been there": [{ K: "all: nothing" }, [
    [put("Island"), "all: 1 Island"],
    [out("Island"), "all: nothing"],
    [takes("other expansion"), "other expansion: nothing"],
    [2, "other expansion: nothing (notAccepted 1)"],
    [1, "other expansion: nothing"],
    [3, "all: nothing"],
  ]],
  "a copy waits for the change that refuses it": [{ K: "all: 1 Island", S: "Bolt" }, [
    [out("Island"), "all: nothing"],
    [takes("S"), "S: nothing"],
    [1, "S: nothing (notAccepted 1)"],
    [takes("all"), "all: nothing"],
    [takes("other expansion"), "other expansion: nothing"],
    [4, "all: nothing"],
    [2, "all: 1 Island"],
  ]],
  "a copy that waits comes back, whatever has happened since": [{ K: "all: 1 Pikachu", S: "Bolt" }, [
    [takes("expansion"), "expansion: nothing"],
    [takes("magic"), "magic: nothing"],
    [1, "magic: nothing (notAccepted 1)"],
    [takes("S"), "S: nothing"],
    [takes("all"), "all: nothing"],
    [2, "all: 1 Pikachu"],
    [3, "all: 1 Pikachu"],
    [4, "all: 1 Pikachu"],
  ]],
  // The three moments are compared at the end, with everything else.
  "the moments of two languages, taken back in the same order": [{ K: "all: 1 Island, 2 Forest, 1 Island en" }, [
    [out("Island"), "all: 1 Island en, 2 Forest"],
    [out("Island en"), "all: 2 Forest"],
    [1, "all: 1 Island, 2 Forest"],
    [2, "all: 1 Island, 1 Island en, 2 Forest"],
  ]],
  "the moments of two languages, with a new copy between": [{ K: "all: 1 Island, 1 Island en, 2 Forest", owned: { Island: 2 } }, [
    [out("Island"), "all: 1 Island en, 2 Forest"],
    [put("Island"), "all: 1 Island en, 1 Island, 2 Forest"],
    [out("Island en"), "all: 1 Island, 2 Forest"],
    [2, "all: 2 Forest"],
    [1, "all: 1 Island, 2 Forest"],
    [3, "all: 1 Island, 1 Island en, 2 Forest"],
  ]],
  "the same, in the other order": [{ K: "all: 1 Island, 2 Forest, 1 Island en", owned: { Island: 2 } }, [
    [out("Island"), "all: 1 Island en, 2 Forest"],
    [put("Island"), "all: 1 Island en, 1 Island, 2 Forest"],
    [out("Island en"), "all: 1 Island, 2 Forest"],
    [1, "all: 1 Island x2, 2 Forest"],
    [3, "all: 1 Island x2, 1 Island en, 2 Forest"],
    [2, "all: 1 Island, 1 Island en, 2 Forest"],
  ]],
  "the same, with the plus of the counter": [{ K: "all: 1 Island, 2 Forest, 1 Island en" }, [
    [out("Island"), "all: 1 Island en, 2 Forest"],
    [plus("Island"), "all: 1 Island en, 1 Island, 2 Forest"],
    [out("Island en"), "all: 1 Island, 2 Forest"],
    [1, "all: 1 Island, 2 Forest"],
    [3, "all: 1 Island, 1 Island en, 2 Forest"],
    [2, "all: 1 Island, 1 Island en, 2 Forest"],
  ]],
  "a copy used elsewhere stays there, and the note says it": [{ K: "all: 1 Island" }, [
    [out("Island"), "all: nothing"],
    [putElsewhere("Island"), "all: nothing"],
    [1, "all: nothing (used 1)"],
    [2, "all: nothing"],
  ]],
};

const CUSTOM_SETS: Record<string, Story> = {
  "a copy waits for the list": [{ K: "S: 1 Island, 2 Forest", S: "Island, Forest" }, [
    [out("Island"), "S: 2 Forest"],
    [list("Forest"), "S: 2 Forest"],
    [1, "S: 2 Forest (notAccepted 1)"],
    [2, "S: 1 Island, 2 Forest"],
  ]],
  "two reasons, and the list goes back first": [{ K: "all: 1 Island, 2 Forest", S: "Island, Forest" }, [
    [out("Island"), "all: 2 Forest"],
    [list("Forest"), "all: 2 Forest"],
    [takes("S"), "S: 2 Forest"],
    [1, "S: 2 Forest (notAccepted 1)"],
    [2, "S: 1 Island, 2 Forest"],
    [3, "all: 1 Island, 2 Forest"],
  ]],
  "two reasons, and the choice of the set goes back first": [{ K: "all: 1 Island, 2 Forest", S: "Island, Forest" }, [
    [out("Island"), "all: 2 Forest"],
    [list("Forest"), "all: 2 Forest"],
    [takes("S"), "S: 2 Forest"],
    [1, "S: 2 Forest (notAccepted 1)"],
    [3, "all: 1 Island, 2 Forest"],
    [2, "all: 1 Island, 2 Forest"],
  ]],
  "a copy waits for the list of a set that the collection has left": [{ K: "all: 1 Island, 2 Forest", S: "Island, Forest" }, [
    [out("Island"), "all: 2 Forest"],
    [list("Forest"), "all: 2 Forest"],
    [takes("S"), "S: 2 Forest"],
    [1, "S: 2 Forest (notAccepted 1)"],
    [takes("expansion"), "expansion: 1 Forest"],
    [2, "expansion: 1 Forest, 2 Island (pocketTaken 1)"],
    [4, "S: 1 Island, 2 Forest"],
    [3, "all: 1 Island, 2 Forest"],
  ]],
  // The copy that waits is written in the first change, which is older than the one that had changed its moment.
  "the moment of a copy that waits in an older change": [{ K: "S: 1 Island en, 1 Island", S: "Island, Forest" }, [
    [takes("all"), "all: 1 Island en, 1 Island"],
    [out("Island en"), "all: 1 Island"],
    [list("Forest"), "all: 1 Island"],
    [1, "S: nothing (copiesSentBack 1)"],
    [2, "S: nothing (notAccepted 1)"],
    [3, "S: 1 Island en, 1 Island"],
  ]],
  "a new list that has nothing to do with the copy": [{ K: "all: 1 Pikachu, 2 Forest", S: "Island, Forest" }, [
    [out("Pikachu"), "all: 2 Forest"],
    [takes("S"), "S: 2 Forest"],
    [list("Forest", "Island"), "S: 2 Forest"],
    [1, "S: 2 Forest (notAccepted 1)"],
    [takes("all"), "all: 1 Forest"],
    [3, "all: 1 Forest"],
    [4, "S: 2 Forest"],
    [2, "all: 1 Pikachu, 2 Forest"],
  ]],
  "two copies of one removal that wait for different changes": [{ K: "all: 1 Island, 2 Forest, 3 Pikachu", S: "Island, Forest" }, [
    [outTogether("Island", "Pikachu"), "all: 2 Forest"],
    [list("Forest"), "all: 2 Forest"],
    [takes("S"), "S: 2 Forest"],
    [1, "S: 2 Forest (notAccepted 2)"],
    [2, "S: 1 Island, 2 Forest"],
    [3, "all: 1 Island, 2 Forest, 3 Pikachu"],
  ]],
  "a card that only the new list has": [{ K: "S: 1 Island", S: "Island" }, [
    [list("Island", "Forest"), "S: 1 Island"],
    [put("Forest"), "S: 1 Island, 2 Forest"],
    [1, "S: 1 Island (copiesSentBack 1)"],
    [2, "S: 1 Island"],
  ]],
  "the pocket of a card that leaves with an old list": [{ K: "expansion: 1 Island, 2 Forest", S: "Forest, Bolt" }, [
    [list("Island"), "expansion: 1 Island, 2 Forest"],
    [takes("S"), "S: 1 Island"],
    [1, "S: nothing (copiesSentBack 1)"],
    [2, "expansion: 1 Island, 2 Forest"],
  ]],
  "two lists go back one at a time": [{ K: "S: 1 Island, 2 Forest", S: "Island, Forest" }, [
    [list("Forest"), "S: 2 Forest"],
    [list("Forest", "Pikachu"), "S: 2 Forest"],
    [put("Pikachu"), "S: 2 Forest, 3 Pikachu"],
    [1, "refused, superseded"],
    [2, "S: 2 Forest (copiesSentBack 1)"],
    [1, "S: 1 Island, 2 Forest"],
  ]],
  "the set is deleted and comes back": [{ K: "S: 1 Forest, 4 Island", S: "Island, Forest, Bolt" }, [
    [deleted, "all: 1 Island, 2 Forest"],
    [1, "S: 1 Forest, 4 Island"],
  ]],
  "another card came in while the set was deleted": [{ K: "S: 1 Island", S: "Island, Forest" }, [
    [deleted, "all: 1 Island"],
    [put("Pikachu"), "all: 1 Island, 2 Pikachu"],
    [1, "all: 1 Island, 2 Pikachu (collectionsLeftOut)"],
    [2, "all: 1 Island"],
  ]],
  "another choice was made while the set was deleted": [{ K: "S: 1 Island", S: "Island, Forest" }, [
    [deleted, "all: 1 Island"],
    [takes("expansion"), "expansion: 1 Island"],
    [1, "expansion: 1 Island (collectionsLeftOut)"],
    [2, "all: 1 Island"],
  ]],
  "the choice of the set was undone while it was deleted": [{ K: "magic: 1 Island", S: "Island, Forest" }, [
    [takes("S"), "S: 1 Island"],
    [deleted, "all: 1 Island"],
    [1, "all: 1 Island"],
    [2, "magic: 1 Island"],
  ]],
  "the same, with a card that the first limit does not take": [{ K: "magic: 1 Island", S: "Island, Forest" }, [
    [takes("S"), "S: 1 Island"],
    [deleted, "all: 1 Island"],
    [put("Pikachu"), "all: 1 Island, 2 Pikachu"],
    [1, "all: 1 Island, 2 Pikachu"],
    [2, "all: 1 Island, 2 Pikachu (collectionsLeftOut)"],
    [3, "all: 1 Island"],
  ]],
  "the collection had left the set before it was deleted": [{ K: "S: 1 Forest, 2 Island", S: "Island, Forest" }, [
    [takes("all"), "all: 1 Island, 2 Forest"],
    [deleted, "all: 1 Island, 2 Forest"],
    [1, "all: 1 Forest, 2 Island"],
    [2, "S: 1 Forest, 2 Island"],
  ]],
  "a new list, then the set is deleted": [{ K: "S: 1 Island, 2 Forest", S: "Island, Forest" }, [
    [list("Forest"), "S: 2 Forest"],
    [deleted, "all: 1 Forest"],
    [1, "refused, missing"],
    [2, "S: 2 Forest"],
    [1, "S: 1 Island, 2 Forest"],
  ]],
};

describe("one collection", () => test.each(Object.entries(COLLECTIONS))("%s", (_, story) => play(story)));
describe("custom sets", () => test.each(Object.entries(CUSTOM_SETS))("%s", (_, story) => play(story)));

test("random changes, taken back in another order, leave what was there before", async () => {
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
  const four = [0, 1, 2, 3].map(async (n) => {
    for (const seed of seeds.filter((one) => one % 4 === n)) expect(await randomMoves(seed), `seed ${seed}`).toEqual([]);
  });
  await Promise.all(four);
});
