// A program like src/jobs/main.ts with parts that exist only here, for program.test.ts.
import { source } from "@/jobs/http.ts";
import type { Part } from "@/jobs/parts.ts";
import { program } from "@/jobs/program.ts";
import { record } from "@/jobs/record.ts";
import { sql } from "@/server/db.ts";

const parts: Record<string, Part> = {
  "sets scryfall": (context, [address]) =>
    record(context, { job: "sets", source: "scryfall" }, async (run) => {
      run.stats.sets = await source({ perSecond: 10, signal: context.signal }).json(address!);
    }),
  "rates ecb": (context) => record(context, { job: "rates", source: "ecb" }, async () => void (await source({ perSecond: 10, signal: context.signal, silence: 200, waits: [] }).text(process.env.SILENT!))),
  value: (context, [seconds = "0"]) => record(context, { job: "value" }, async () => void (await sql`SELECT pg_sleep(${seconds}::int)`.execute(context.db))),
};

process.exit(await program(process.argv.slice(2), parts));
