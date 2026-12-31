// Each rule of eslint.rules.mjs refuses an example, in the files where eslint.config.mjs says that it counts, and leaves the right way alone.
import { ESLint } from "eslint";
import { expect, test } from "vitest";

const eslint = new ESLint({ cwd: `${import.meta.dirname}/..` });
/** The rules of the project that refuse this text in this file. */
async function refusedIn(file: string, text: string): Promise<string[]> {
  const [result] = await eslint.lintText(text, { filePath: `${import.meta.dirname}/../${file}` });
  const broken = result!.messages.find(({ fatal }) => fatal);
  if (broken) throw new Error(`${file}: ${broken.message}`);
  return [...new Set(result!.messages.flatMap(({ ruleId }) => (ruleId?.startsWith("project/") ? [ruleId.slice("project/".length)] : [])))];
}

const SCREEN = "src/features/cards/list.tsx";

test.each([
  ["a package", `import { sql } from "kysely"; export const x = sql;`],
  ["a part of it", `import { jsonArrayFrom } from "kysely/helpers/postgres"; export const x = jsonArrayFrom;`],
  ["its type", `import type { Pool } from "pg"; export type X = Pool;`],
  ["its type, inside a line", `export type X = import("pg").Pool;`],
  ["loaded later", `export const x = () => import("pg");`],
  ["given on", `export { Pool } from "pg";`],
])("the database is only for the server: %s", async (_, text) => {
  expect(await refusedIn(SCREEN, text)).toEqual(["database-in-server"]);
  expect(await refusedIn("scripts/some.ts", text)).toEqual(["database-in-server"]);
  for (const file of ["src/jobs/prices.ts", "test/server/some.test.ts"]) expect(await refusedIn(file, text)).toEqual([]);
  expect(await refusedIn("src/server/some.ts", `import "server-only"; ${text}`)).toEqual([]);
});

test.each([
  ["read", `export const x = process.env.DATABASE_URL;`],
  ["taken apart", `const { env } = process; export const x = env.DATABASE_URL;`],
  ["imported", `import { env } from "node:process"; export const x = env.DATABASE_URL;`],
])("the environment is only for the server: %s", async (_, text) => {
  expect(await refusedIn(SCREEN, text)).toEqual(["environment-in-server"]);
  for (const file of ["src/instrumentation.ts", "src/jobs/main.ts", "scripts/some.ts", "test/some.test.ts"]) expect(await refusedIn(file, text)).toEqual([]);
});

test("a feature does not import from the inside of another one", async () => {
  for (const from of ["@/features/collections/moves.ts", "../collections/moves.ts", "@/features/collections/binder/index.ts"]) {
    expect(await refusedIn(SCREEN, `import { x } from "${from}"; export const y = x;`)).toEqual(["feature-door"]);
  }
  for (const from of ["@/features/collections", "@/features/collections/index.ts", "../collections/server.ts", "@/features/cards/filters.ts", "./filters.ts", "@/lib/calls.ts"]) {
    expect(await refusedIn(SCREEN, `import { x } from "${from}"; export const y = x;`)).toEqual([]);
  }
  expect(await refusedIn("src/app/(app)/cards/page.tsx", `import { x } from "@/features/cards/list.tsx"; export default x;`)).toEqual([]);
});

const NEXT = `import { action, guestAction, serve, readRoute, pageData } from "@/server/next.ts";`;

test("a file of actions exports only what action or guestAction has made", async () => {
  const file = "src/app/(app)/cards/actions.ts";
  for (const wrong of [
    `export async function add() {}`,
    `export const add = async () => {};`,
    `export const add = pageData(x);`,
    `export default action(x);`,
    `const add = async () => {}; export { add };`,
    `export { add } from "./other.ts";`,
    `export * from "./other.ts";`,
    `export const good = action(x), bad = x;`,
  ]) {
    expect(await refusedIn(file, `"use server"; ${NEXT} ${wrong}`), wrong).toEqual(["actions-made-by-action"]);
    expect(await refusedIn(file, `${NEXT} ${wrong}`), wrong).toEqual([]);
  }
  expect(await refusedIn(file, `"use server"; import { action } from "./mine.ts"; export const add = action(x);`)).toEqual(["actions-made-by-action"]);
  expect(await refusedIn(file, `"use server"; ${NEXT} export const add = action(x); export const signIn = guestAction(y); export type Add = typeof add;`)).toEqual([]);
});

test("an action is never inside a function", async () => {
  for (const text of [
    `export function Page() { async function save() { "use server"; } return save; }`,
    `export const Page = () => { const save = async () => { "use server"; }; return save; };`,
  ]) {
    expect(await refusedIn("src/app/(app)/page.tsx", text)).toEqual(["no-inline-action"]);
  }
});

test("a route exports only what serve or readRoute has made, except the one of the health", async () => {
  const file = "src/app/api/photos/[photoId]/route.ts";
  for (const wrong of [`export const GET = () => new Response();`, `export async function POST() {}`, `export const dynamic = "force-static";`, `export const GET = action(x);`, `export { health as GET } from "@/server/next.ts";`]) {
    expect(await refusedIn(file, `${NEXT} ${wrong}`), wrong).toEqual(["routes-made-by-serve"]);
  }
  expect(await refusedIn(file, `${NEXT} export const GET = serve(x); export const POST = readRoute(y);`)).toEqual([]);
  expect(await refusedIn("src/app/api/health/route.ts", `export { health as GET } from "@/server/next.ts";`)).toEqual([]);
});

test.each([
  ["crypto.randomUUID", `export const x = () => crypto.randomUUID();`],
  ["crypto.subtle", `export const x = () => window.crypto.subtle;`],
  ["navigator.clipboard", `export const x = () => navigator.clipboard.writeText("");`],
  ["navigator.clipboard, asked for first", `export const x = () => globalThis.navigator?.clipboard?.writeText("");`],
  ["navigator.share", `export const x = () => { const { share } = navigator; return share; };`],
  ["navigator.serviceWorker", `export const x = () => navigator["serviceWorker"];`],
  ["navigator.mediaDevices", `export const x = () => navigator.mediaDevices.getUserMedia({ video: true });`],
  ["Notification", `export const x = () => new Notification("");`],
])("what a plain address does not have is not used in the browser: %s", async (_, text) => {
  expect(await refusedIn(SCREEN, text)).toEqual(["works-on-http"]);
  expect(await refusedIn("src/server/some.ts", `import "server-only"; ${text}`)).toEqual([]);
});

test("what only has the same name is fine in the browser", async () => {
  expect(await refusedIn(SCREEN, `export const x = (row: { share: number }) => row.share + navigator.language.length + crypto.getRandomValues(new Uint8Array(1))[0]!;`)).toEqual([]);
  expect(await refusedIn("src/lib/copy-text.ts", `export const x = () => navigator.clipboard.writeText("");`)).toEqual([]);
});

test("the page is asked again only with reread", async () => {
  const use = `import { useRouter } from "next/navigation";`;
  for (const wrong of [
    `export function X() { const router = useRouter(); return () => router.refresh(); }`,
    `export function X() { const way = useRouter(); return () => way.refresh(); }`,
    `export function X() { const { refresh } = useRouter(); return refresh; }`,
    `export function X() { return useRouter().refresh; }`,
    `export const x = (router: { refresh: () => void }) => router.refresh();`,
  ]) {
    expect(await refusedIn(SCREEN, `${use} ${wrong}`), wrong).toEqual(["reread-only"]);
    expect(await refusedIn("src/app/(app)/error.tsx", `${use} ${wrong}`), wrong).toEqual([]);
  }
  expect(await refusedIn(SCREEN, `${use} export function X(list: { refresh: () => void }) { useRouter().push("/"); list.refresh(); }`)).toEqual([]);
});

test("the texts come through src/i18n", async () => {
  const text = `import { useTranslations } from "use-intl"; export const x = useTranslations;`;
  expect(await refusedIn(SCREEN, text)).toEqual(["texts-through-i18n"]);
  expect(await refusedIn("src/i18n/use-t.ts", text)).toEqual([]);
});

test("a file of the server says that it is only for the server", async () => {
  expect(await refusedIn("src/server/cards/cards.ts", `export const x = 1;`)).toEqual(["server-only"]);
  expect(await refusedIn("src/server/cards/cards.ts", `// The list.\nimport "server-only"; export const x = 1;`)).toEqual([]);
});

test("only the panel of the deleted users makes a subject for another person", async () => {
  for (const text of [
    `import { deletedAccount } from "../subject.ts"; export const x = deletedAccount;`,
    `import { self, deletedAccount as other } from "@/server/subject.ts"; export const x = [self, other];`,
    `import * as subject from "../subject.ts"; export const x = subject;`,
    `export { deletedAccount } from "../subject.ts";`,
    `export * from "../subject.ts";`,
    `export const x = () => import("../subject.ts");`,
  ]) {
    expect(await refusedIn("src/server/cards/cards.ts", `import "server-only"; ${text}`), text).toEqual(["only-the-panel"]);
    expect(await refusedIn("src/jobs/some.ts", text.replaceAll("../", "../server/")), text).toEqual(["only-the-panel"]);
    expect(await refusedIn("src/server/deleted-users/deleted-users.ts", `import "server-only"; ${text}`), text).toEqual([]);
  }
  expect(await refusedIn("src/server/cards/cards.ts", `import "server-only"; import { self, type Subject } from "../subject.ts"; export const x = self; export type X = Subject;`)).toEqual([]);
});
