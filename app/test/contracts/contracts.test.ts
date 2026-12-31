// Rules that every contract follows. They need no database: `pnpm contracts` runs them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { examples } from "./examples/index.ts";
import { readAddress, writeAddress } from "../../src/contracts/cards.ts";
import type { Operation } from "../../src/contracts/core.ts";
import { resultOf } from "../../src/contracts/core.ts";
import { always } from "../../src/contracts/errors.ts";
import { domains, operations, operationsIn } from "../../src/contracts/index.ts";
import { UserId } from "../../src/contracts/values.ts";

const all = Object.entries(domains).flatMap(([file, domain]) =>
  operationsIn(domain).map(([key, operation]) => ({ file, key, operation, example: examples[file]?.[key] })),
);

const each = (title: string, run: (item: (typeof all)[number]) => void) => {
  for (const item of all) test(`${item.operation.name}: ${title}`, () => run(item));
};

/** Every object schema inside a schema, with its path. */
function objectsIn(schema: z.ZodType, path = "", seen = new Set<z.ZodType>()): { path: string; strict: boolean }[] {
  if (seen.has(schema)) return [];
  seen.add(schema);
  const def = schema.def as unknown as Record<string, unknown>;
  const inside = Object.entries(def).flatMap(([key, value]): [string, z.ZodType][] => {
    if (value instanceof z.ZodType) return [[`${path}.${key}`, value]];
    if (Array.isArray(value)) return value.flatMap((v, i): [string, z.ZodType][] => (v instanceof z.ZodType ? [[`${path}.${key}[${i}]`, v]] : []));
    if (key === "shape") return Object.entries(value as Record<string, z.ZodType>).map(([k, v]) => [`${path}.${k}`, v]);
    return [];
  });
  const own = def.type === "object" ? [{ path, strict: (def.catchall as z.ZodType | undefined)?.def.type === "never" }] : [];
  return [...own, ...inside.flatMap(([p, s]) => objectsIn(s, p, seen))];
}

test("every name is used once", () => {
  assert.equal(operations.size, all.length);
});

each("its name is the file and the export", ({ file, key, operation }) => {
  // So `customSets.remove` is the export `remove` of custom-sets.ts, and nobody has to look for it.
  assert.equal(operation.name, `${file.replace(/-(.)/g, (_, letter: string) => letter.toUpperCase())}.${key}`);
});

test("an address that is not a page starts with /api/", () => {
  // Everything else belongs to the pages, and the check of the session looks only at those.
  for (const { operation } of all) if (operation.kind === "file") assert.match(operation.path, /^\/api\/[a-z]/, operation.name);
});

test("what only the administrator can do does not exist for the others", () => {
  for (const { operation } of all) if (operation.who === "administrator") assert.ok("notFound" in operation.errors, operation.name);
});

test("only these work without a session", () => {
  // A new one is added here on purpose, and in WU-13, step 6.
  const open = all.filter(({ operation }) => operation.who === "guest").map(({ operation }) => operation.name);
  assert.deepEqual(open.sort(), [
    "accounts.register",
    "accounts.registration",
    "accounts.signIn",
    "accounts.signOut",
    "health.check",
    "images.door",
    "notices.calendarFeed",
  ]);
});

/** Whether something in a schema is the id of a user. */
function namesSomebody(schema: z.ZodType): boolean {
  const parts = Object.values(schema.def).flatMap((part: unknown) => (part instanceof z.ZodType ? [part] : typeof part === "object" && part !== null ? Object.values(part) : []));
  return schema === UserId || parts.some((part) => part instanceof z.ZodType && namesSomebody(part));
}

test("only the administrator names another person", () => {
  // Whose rows are read or changed comes from the session. A new one is added here on purpose, and has to look at the role by itself (WU-53, step 2).
  const naming = all.filter(({ operation }) => namesSomebody(operation.input));
  const others = naming.filter(({ file }) => file !== "deleted-users").map(({ operation }) => operation.name);
  assert.deepEqual(others.sort(), ["accounts.close", "notices.markRead"]);
  for (const { operation } of naming) if (operation.name !== "notices.markRead") assert.equal(operation.who, "administrator", operation.name);
  // For the bell it is only in the key of a new account, and there it marks nothing for anybody else (test/server/notices.test.ts).
  const { input } = operations.get("notices.markRead")!;
  const withKey = (key: object) => input.safeParse({ keys: [key] }).success;
  assert.deepEqual([withKey({ kind: "registered", userId: "2" }), withKey({ kind: "released", setId: "1", userId: "2" }), input.safeParse({ keys: [], userId: "2" }).success], [true, false, false]);
});

test("who receives a file can say that it is too large", () => {
  for (const { operation } of all) if (operation.kind === "file" && operation.sends) assert.ok("fileTooLarge" in operation.errors, operation.name);
});

test("a code of refusal has the same details everywhere", () => {
  const known = new Map<string, z.ZodType>(Object.entries(always));
  for (const { operation } of all) {
    for (const [code, details] of Object.entries(operation.errors as Record<string, z.ZodType>)) {
      assert.match(code, /^[a-z][A-Za-z]*$/);
      assert.ok(!(code in always), `${operation.name} lists ${code}, which can always come`);
      assert.equal(known.get(code) ?? details, details, `${code} has two shapes, the second in ${operation.name}`);
      known.set(code, details);
    }
  }
});

test("the address of the card list says again everything that it has said", () => {
  const trip = (address: string) => String(writeAddress(readAddress(new URLSearchParams(address))));
  const address = "game=magic&q=dragon&set=12%2C40&free=1&sort=price&dir=asc&view=table&page=3";
  assert.equal(trip(address), address);
  assert.equal(trip("game=chess&set=none&sort=size&page=zero"), "", "a wrong word is left out");
});

test("a word written twice in the address is read in the same way on the server and in the browser", () => {
  const address = "game=pokemon&game=magic&q=a&q=b&set=12&set=40&free=0&free=1&sort=name&sort=price&dir=desc&dir=asc&view=grid&view=table&page=2&page=3";
  const inTheBrowser = new URLSearchParams(address);
  const onTheServer = Object.fromEntries([...new Set(inTheBrowser.keys())].map((word) => [word, inTheBrowser.getAll(word)]));
  assert.deepEqual(readAddress(inTheBrowser), readAddress(onTheServer));
  assert.equal(String(writeAddress(readAddress(inTheBrowser))), "game=magic&q=b&set=12%2C40&free=1&sort=price&dir=asc&view=table&page=3");
});

each("unknown fields are refused, never dropped in silence", ({ operation }) => {
  const parts: [string, z.ZodType][] = [["input", operation.input], ...Object.entries(operation.errors as Record<string, z.ZodType>)];
  if (operation.output) parts.push(["output", operation.output]);
  for (const [name, schema] of parts) {
    for (const { path, strict } of objectsIn(schema)) assert.ok(strict, `${name}${path} is not a strictObject`);
  }
});

each("only what changes something can be undone, and it is never a GET", ({ operation }) => {
  if (operation.kind === "writing") assert.ok(!("live" in operation));
  if (operation.kind === "file" && operation.sends) assert.equal(operation.method, "POST");
  if (operation.kind === "file" && operation.method === "GET") assert.ok(operation.returns);
});

each("its example follows the contract and survives the trip as JSON", ({ operation, example }) => {
  assert.ok(example, "there is no example");
  operation.input.parse(example.input);
  const refusals = Object.entries(operation.errors as Record<string, z.ZodType>);
  for (const [code, details] of refusals) {
    const shown = example.refusals?.[code];
    if (details.def.type === "object" && Object.keys((details as z.ZodObject).shape).length > 0) assert.ok(shown, `no example of the refusal ${code}`);
    if (shown !== undefined) check(operation, { ok: false, error: { code, details: shown } });
  }
  check(operation, { ok: true, data: example.output, changeId: operation.kind === "writing" && operation.undo ? "5f0c7a52-6a3e-4a55-9d0f-0b9f2f4b8f11" : null });
});

function check(operation: Operation, result: unknown) {
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.deepEqual(resultOf(operation).parse(result), result);
}
