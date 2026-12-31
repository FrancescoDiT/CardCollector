// What every-operation.test.ts needs to know of an operation, and what a person has. The data of each domain are in a file of its own, every/<domain>.ts.
import { z } from "zod";
import { SessionId } from "@/contracts/accounts.ts";
import type { Operation } from "@/contracts/core.ts";
import * as values from "@/contracts/values.ts";
import type { Viewer } from "@/server/session.ts";
import { tablesOf } from "./tables.ts";

const schemas = { ...values, SessionId };
/** The table and the column of each kind of id that belongs to a person, by the name of its schema. */
const OWNED = {
  PlaceId: ["place", "place_id"], HoldingId: ["holding", "holding_id"], PhotoId: ["holding_photo", "photo_id"], MovementId: ["movement", "movement_id"],
  ImportId: ["import_batch", "import_batch_id"], CollectionId: ["collection", "collection_id"], CustomSetId: ["custom_set", "custom_set_id"],
  WishId: ["wishlist_item", "wishlist_item_id"], AlertId: ["price_alert", "price_alert_id"], SavedFilterId: ["saved_filter", "saved_filter_id"],
  ImportDraftId: ["import_draft", "import_draft_id"], ChangeId: ["change", "change_id"],
  SessionId: ["session", "token_hash"],
} as const;
export type Owned = keyof typeof OWNED;

/** The ids of what a person has, in the order in which test/database/people.ts makes them: `PlaceId[0]` is their box. */
export type Things = { who: Viewer } & Record<Owned, [string, ...string[]]>;

export async function thingsOf(who: Viewer): Promise<Things> {
  const tables = await tablesOf(who);
  const ids = Object.entries(OWNED).map(([kind, [table, column]]) => [kind, tables[table]!.map((row) => String(row[column]).replace("\\x", "")).sort((a, b) => Number(a) - Number(b))]);
  return { who, ...Object.fromEntries(ids) } as Things;
}
/** An id that nobody has. */
export const nobodys = (kind: Owned) => ({ ChangeId: crypto.randomUUID(), SessionId: "0".repeat(64) } as Partial<Record<Owned, string>>)[kind] ?? "999999999";

export type Sample<Input = unknown> = {
  /**
   * Right inputs, made with the things of who asks. All together they have every id of a person that the contract can receive, or the test fails.
   * A writing with an undo has to change something.
   */
  inputs: (mine: Things) => Input[] | Promise<Input[]>;
  /**
   * The answer to an id of somebody else, by its place in the input, such as "filters.places[]": the code of the refusal, or "ignored" when the rest
   * works as if that id did not exist. Without a line it is `notFound`.
   */
  foreign?: Record<string, string>;
  /** What the browser sends to a POST. */
  body?: () => BodyInit;
};

/** The data of a domain. A missing operation is an error of the compiler, and of the test. */
export const samples = <Domain extends Record<string, { contract: Operation }>>(domain: Domain, data: NoInfer<{ [Name in keyof Domain]: Sample<z.input<Domain[Name]["contract"]["input"]>> }>) =>
  (Object.entries(data) as [string, Sample][]).map(([name, sample]) => [domain[name]!.contract.name, sample] as const);

/** Where a contract can receive an id of a person: ["filters.places[]", "PlaceId"]. */
export function ownedIds({ input }: Operation): [path: string, kind: Owned][] {
  const kinds = new Map(Object.keys(OWNED).map((kind) => [schemas[kind as Owned] as z.ZodType, kind as Owned]));
  const found = new Map<string, Owned>();
  const walk = (schema: z.ZodType, path: string) => {
    const kind = kinds.get(schema);
    if (kind) return void found.set(path, kind);
    for (const [name, part] of Object.entries(schema.def)) {
      if (name === "shape") for (const [field, inside] of Object.entries(part as Record<string, z.ZodType>)) walk(inside, path ? `${path}.${field}` : field);
      else for (const inside of Array.isArray(part) ? part : [part]) if (inside instanceof z.ZodType) walk(inside, name === "element" ? `${path}[]` : path);
    }
  };
  walk(input, "");
  return [...found];
}

/** The same input with another id in that place, in the last element of a list. Null when the input has nothing there. */
export function withId(input: unknown, path: string, id: string): unknown {
  const copy = { input: structuredClone(input) };
  const steps = ["input", ...path.replaceAll("[]", ".last").split(".")];
  let place: unknown = copy;
  for (const [i, step] of steps.entries()) {
    if (typeof place !== "object" || place === null) return null;
    const key = step === "last" ? (place as unknown[]).length - 1 : step;
    const inside = place as Record<string | number, unknown>;
    if (inside[key] === undefined || inside[key] === null) return null;
    if (i === steps.length - 1) inside[key] = id;
    place = inside[key];
  }
  return copy.input;
}
