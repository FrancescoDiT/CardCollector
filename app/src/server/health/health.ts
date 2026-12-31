import "server-only";
import type { z } from "zod";
import * as contracts from "@/contracts/health.ts";
import { db, sql } from "../db.ts";
import { defineReading } from "../operation.ts";
import { linesOf, work } from "./lines.ts";

type Source = z.input<typeof contracts.Source>;

export const sources = defineReading(contracts.sources, async () => {
  // With a problem `lastGood` is of the work that has it, as in the bell. For Cardmarket only the prices count: its other runs are started by hand.
  const [{ rows }, { rows: [first] }] = await Promise.all([
    sql<Omit<Source, "lastGood"> & { lastGood: Date | null }>`
      WITH ${work}
      SELECT s.code AS source, CASE WHEN bool_or(w.bad) THEN nullif(min(coalesce(w."lastGood", '-infinity')) FILTER (WHERE w.bad), '-infinity') ELSE max(w."lastGood") END AS "lastGood",
             CASE WHEN count(w.job) = 0 THEN 'never' WHEN bool_or(w.bad) THEN 'problem' ELSE 'ok' END AS state
        FROM ingest.source s LEFT JOIN (
               SELECT *, fails OR job IN ('sets', 'prices') AND coalesce("lastGood", '-infinity') < now() - interval '3 days' AS bad FROM work
             ) w ON w.source_id = s.source_id AND (s.code <> 'cardmarket' OR w.job = 'prices')
       WHERE s.code IN ('cardmarket', 'scryfall', 'tcgdex', 'ygoprodeck') GROUP BY s.code ORDER BY s.code`.execute(db),
    sql<{ day: string | null }>`
      SELECT min(r.source_version) AS day FROM ingest.sync_run r JOIN ingest.source s USING (source_id) WHERE s.code = 'cardmarket' AND r.job = 'prices' AND r.status = 'ok'`.execute(db),
  ]);
  return { sources: rows.map(({ lastGood, ...row }) => ({ ...row, lastGood: lastGood?.toISOString() ?? null })), pricesSince: first!.day };
});

export const problems = defineReading(contracts.problems, async () => ({
  problems: (await linesOf(db)).map(({ lastGood, ...line }) => ({ ...line, lastGood: lastGood?.toISOString() ?? null })),
}));
