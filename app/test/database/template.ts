// The databases of the tests. Every test file works on a copy of its own, made from a template that has the migrations, the base data and invented cards.
// A template is filled once and then used by all the runs, also by more of them at the same time. Its name says what it was made of, so after a new
// migration there is another one, and nobody takes away the one of a run that has already started.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";
import pg from "pg";
import { fillSmall } from "./small.ts";

/** The small one has some cards for each case that the units name. The large one has as many as the real sources, and takes a minute or two to fill. */
export type Kind = "small" | "large";

/** The owner of the tables, on the server of the tests. Without the variable it is the development database of compose.dev.yaml. */
const OWNER = process.env.DATABASE_URL || "postgres://cardcollector:testonly@127.0.0.1:5433/cardcollector";
const PASSWORDS = { app: process.env.APP_DB_PASSWORD || "testonly", jobs: process.env.JOBS_DB_PASSWORD || "testonly" };

/** The address of a database for one of the three who use it: the app and the jobs cannot do everything that the owner can. */
export function addressOf(database: string, who: "owner" | "app" | "jobs"): string {
  const url = new URL(OWNER);
  url.pathname = `/${database}`;
  if (who !== "owner") Object.assign(url, { username: `cardcollector_${who}`, password: PASSWORDS[who] });
  return url.href;
}

export async function connect(address = OWNER): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: address });
  await client.connect().catch((error: unknown) => {
    throw new Error("the database of the tests does not answer. `pnpm db:up` starts the one for the development", { cause: error });
  });
  return client;
}

// ---------- what a template is made of ----------

const at = (path: string) => new URL(path, import.meta.url);
const MIGRATIONS = at("../../../db/migrations/");
const FILLED_BY: Record<Kind, URL[]> = {
  small: ["./small.ts", "./catalogue.ts", "./people.ts"].map(at),
  large: [at("../seed.sql")],
};

const migrations = async () => (await readdir(MIGRATIONS)).filter((name) => name.endsWith(".sql")).sort().map((name) => new URL(name, MIGRATIONS));

/** Changes with every file that a template is made of. */
export async function madeOf(kind: Kind): Promise<string> {
  const hash = createHash("sha256");
  for (const file of [...(await migrations()), at("./template.ts"), ...FILLED_BY[kind]]) hash.update(`${basename(file.pathname)}\n`).update(await readFile(file));
  return hash.digest("hex");
}
/** The day is in it too: the prices and the releases of a template end on the day when it was made. */
async function nameOf(client: pg.Client, kind: Kind): Promise<string> {
  const { rows: [now] } = await client.query<{ day: string }>("SELECT current_date::text AS day");
  return `cards_${kind}_${createHash("sha256").update((await madeOf(kind)) + now!.day).digest("hex").slice(0, 12)}`;
}

/** Fills a database that nobody else sees, and gives it its name at the end: a template that has its name is whole. */
async function make(client: pg.Client, kind: Kind, name: string, hidden: string) {
  await client.query(`CREATE DATABASE ${hidden} TEMPLATE template0`);
  const owner = await connect(addressOf(hidden, "owner"));
  try {
    await owner.query("SET synchronous_commit = off");
    for (const file of await migrations()) await owner.query((await readFile(file, "utf8")).split(/^-- migrate:down/m)[0]!);
    if (kind === "small") await fillSmall(owner);
    else await owner.query(await readFile(at("../seed.sql"), "utf8"));
  } finally {
    await owner.end();
  }
  await client.query(`ALTER DATABASE ${hidden} RENAME TO ${name}`);
  await client.query(`ALTER DATABASE ${name} ALLOW_CONNECTIONS false`); // a copy waits for who is connected
}

// ---------- the runs ----------

// Two numbers name a lock. PostgreSQL frees them when the connection ends, also after a `kill`, so they say who is still working.
const RUN = 4001;
const USED = 4002;
const MAKING = 4003;
const numberOf = (template: string) => Number.parseInt(template.slice(-12, -4), 16) | 0;

/** `ready` comes when the template is whole. A copy asked before waits for it. */
export type Prepared = { template: string; run: number; ready: Promise<void>; end: () => Promise<void> };

/** Finds the template or makes it, and keeps it until `end`. */
export async function prepare(kind: Kind): Promise<Prepared> {
  const client = await connect();
  const run = randomInt(1, 2 ** 31);
  await client.query("SELECT pg_advisory_lock($1, $2)", [RUN, run]);
  const template = await nameOf(client, kind);
  const making = [MAKING, numberOf(template)];
  await client.query("SELECT pg_advisory_lock_shared($1, $2)", [USED, numberOf(template)]);
  // Either this run makes the template, or it waits for the one that does. In both cases somebody has the lock from now until the template is there
  const { rows: [mine] } = await client.query<{ free: boolean }>("SELECT pg_try_advisory_lock($1, $2) AS free", making);
  const work = async () => {
    if (!mine!.free) await client.query("SELECT pg_advisory_lock($1, $2)", making);
    try {
      if (!(await isThere(client, template))) {
        if (kind === "large") console.log("Filling the large database of the tests, once a day. The tests that need it wait.");
        await make(client, kind, template, `cards_of_${run}_template`);
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock($1, $2)", making);
    }
    await clean(client, template);
  };
  return { template, run, ready: work(), end: () => client.end() };
}
const isThere = async (client: pg.Client, name: string) => (await client.query("SELECT FROM pg_database WHERE datname = $1", [name])).rowCount! > 0;

/** Takes away the copies of the runs that were killed, and the templates that nobody has used for some hours. */
async function clean(client: pg.Client, mine: string) {
  const { rows } = await client.query<{ name: string; old: boolean }>(`
    SELECT datname AS name, (pg_stat_file('base/' || oid || '/PG_VERSION', true)).modification < now() - interval '3 hours' IS TRUE AS old
      FROM pg_database WHERE datname ~ '^cards_(of|small|large)_'`);
  for (const { name, old } of rows) {
    const run = /^cards_of_(\d+)_/.exec(name)?.[1];
    if (name === mine || (!run && !old)) continue;
    const lock = run ? [RUN, Number(run)] : [USED, numberOf(name)];
    const { rows: [answer] } = await client.query<{ free: boolean }>("SELECT pg_try_advisory_lock($1, $2) AS free", lock);
    if (!answer!.free) continue;
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query("SELECT pg_advisory_unlock($1, $2)", lock);
  }
}

/** A database like the template, for one test file. */
export async function copyOf({ template, run }: Pick<Prepared, "template" | "run">): Promise<{ name: string; drop: () => Promise<void> }> {
  const name = `cards_of_${run}_${randomBytes(6).toString("hex")}`;
  const client = await connect();
  try {
    await client.query("SELECT pg_advisory_lock_shared($1, $2)", [MAKING, numberOf(template)]);
    if (!(await isThere(client, template))) throw new Error(`${template} could not be filled: the reason is in the output of this run`);
    await client.query(`CREATE DATABASE ${name} TEMPLATE ${template}`);
    // Many small changes, and a disk that is slow to say that it has written each of them. The large copies wait for it, because there the time is measured
    if (template.startsWith("cards_small_")) await client.query(`ALTER DATABASE ${name} SET synchronous_commit = off`);
  } finally {
    await client.end();
  }
  return {
    name,
    drop: async () => {
      const last = await connect();
      await last.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).finally(() => last.end());
    },
  };
}
