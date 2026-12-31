// Starts a part as the program does, with sources that answer what a test tells them.
import { afterEach, vi } from "vitest";
import { alone } from "@/jobs/context.ts";
import type { Part } from "@/jobs/parts.ts";
import { db, sql } from "@/server/db.ts";

vi.spyOn(console, "log").mockImplementation(() => {});

/** Runs a part with the lock of the programs, and answers whether one of its rows has failed. */
export async function run(part: Part, words: string[] = [], stop = new AbortController().signal): Promise<boolean> {
  let failed = false;
  const mine = await alone(stop, async (context) => {
    await part(context, words);
    failed = context.failed;
  });
  if (!mine) throw new Error("another program is working");
  return failed;
}

type Row = { status: string; error: string | null; version: string | null; stats: Record<string, unknown> };
/** The rows that a job has left in the log. */
export const rowsOf = async (job: string) =>
  (await sql<Row>`SELECT status, error, source_version AS version, stats FROM ingest.sync_run WHERE job = ${job} ORDER BY sync_run_id`.execute(db)).rows;

/** The text that each address answers with, or the number of an error. Every address that was asked is in the answer of this function. */
export function sourcesAnswer(answer: (address: string) => string | number): string[] {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (address: string) => {
    asked.push(address);
    const body = answer(address);
    return Promise.resolve(typeof body === "number" ? new Response(null, { status: body }) : new Response(body));
  });
  return asked;
}
afterEach(() => void vi.unstubAllGlobals());
