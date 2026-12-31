// Runs once before the browser tests: the build, and the database that every test copies.
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepare } from "../database/template.ts";
import { build } from "./build.ts";

/** A folder for each run, with the pictures and the traces of the tests that failed. */
export const RESULTS = fileURLToPath(new URL("../../test-results", import.meta.url));
const DAY = 86_400_000;

export default async function setup() {
  for (const old of await readdir(RESULTS).catch(() => [])) {
    const { mtimeMs = Infinity } = (await stat(join(RESULTS, old)).catch(() => null)) ?? {}; // another run can have taken it away
    if (Date.now() - mtimeMs > DAY) await rm(join(RESULTS, old), { recursive: true, force: true });
  }
  const server = await build();
  const { template, run, ready, end } = await prepare("small");
  await ready;
  process.env.BROWSER_TESTS = JSON.stringify({ template, run, server });
  return end;
}
