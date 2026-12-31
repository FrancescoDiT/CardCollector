// Runs before each test file: a copy of the template, only for this file. The code of the server finds its address where it always looks, with the rights
// that it has on the server: the ones of the jobs in test/jobs, the ones of the app everywhere else. OWNER_DATABASE_URL is the same database for its owner.
import { afterAll, expect, inject } from "vitest";
import { addressOf, copyOf } from "./template.ts";

const copy = await copyOf(inject("database"));
Object.assign(process.env, {
  DATABASE_URL: addressOf(copy.name, expect.getState().testPath!.includes("/test/jobs/") ? "jobs" : "app"),
  OWNER_DATABASE_URL: addressOf(copy.name, "owner"),
});

afterAll(async () => {
  const { db } = globalThis as { db?: { destroy: () => Promise<void> } }; // the pool of src/server/db.ts, when the file has used it
  await db?.destroy().catch(() => {}); // a test can have closed it already
  await copy.drop();
});
