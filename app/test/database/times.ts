// The times that the large tests have measured, in one table at the end: `TIMES=1 pnpm test large`.
import { appendFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Measure = { file: string; what: string; ms: number; limit: number | null };
const pathOf = (run: number) => join(tmpdir(), `cardcollector-times-${run}`);

export const keep = (run: number, measure: Measure) => appendFile(pathOf(run), `${JSON.stringify(measure)}\n`);

/** One line for each thing that took more than a quarter of its limit, or that has none. When it was measured twice, the longer time. */
export async function tableOf(run: number): Promise<string> {
  const text = await readFile(pathOf(run), "utf8").catch(() => "");
  if (text === "") return "";
  await rm(pathOf(run));
  const longest = new Map<string, Measure>();
  for (const line of text.trim().split("\n")) {
    const measure = JSON.parse(line) as Measure;
    const name = `${measure.file}: ${measure.what}`;
    if (measure.ms >= (longest.get(name)?.ms ?? 0)) longest.set(name, measure);
  }
  const rows = [...longest].filter(([, { ms, limit }]) => limit === null || ms > limit / 4);
  const column = (value: number | null) => (value === null ? "" : String(Math.round(value))).padStart(7);
  return [
    "\n Times in ms, and their limits for a computer where nothing else runs\n",
    ...rows.map(([name, { ms, limit }]) => `${column(ms)}${column(limit)}  ${name}`),
    `\n ${longest.size - rows.length} more took less than a quarter of their limit\n\n`,
  ].join("\n");
}
