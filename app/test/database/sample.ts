// `pnpm dev:sample`: the database cardcollector_sample, a copy of the large template, and the folders of the files. What is done in the app stays there
// until a migration changes, or until `pnpm db:sample --new`, which makes it again with prices that end today.
import { mkdir } from "node:fs/promises";
import { connect, madeOf, prepare } from "./template.ts";

const NAME = "cardcollector_sample";
for (const folder of ["images", "photos/small", "prices", "sources"]) await mkdir(new URL(`../../.data/${folder}`, import.meta.url), { recursive: true });

const client = await connect();
const made = await madeOf("large");
const { rows: [old] } = await client.query<{ made: string | null }>("SELECT shobj_description(oid, 'pg_database') AS made FROM pg_database WHERE datname = $1", [NAME]);
if (old?.made !== made || process.argv.includes("--new")) {
  const { template, ready, end } = await prepare("large");
  await ready;
  await client.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
  await client.query(`CREATE DATABASE ${NAME} TEMPLATE ${template}`);
  await client.query(`COMMENT ON DATABASE ${NAME} IS '${made}'`);
  await end();
}
await client.end();
console.log("The sample database is ready. mario, the administrator, and anna sign in with `sample password`.");
