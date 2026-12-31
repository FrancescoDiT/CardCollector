import { readLines, savedFiles } from "../../../prices/files.ts";

/** The trend of each product in the last saved file, or null without a file. Zero and empty are the same: no data. */
export async function lastTrends(): Promise<{ day: string; trends: ReadonlyMap<string, number> } | null> {
  const file = (await savedFiles()).findLast(({ game }) => game === "yugioh");
  if (!file) return null;
  const { columns, rows } = await readLines(file);
  const [id, trend] = [columns.indexOf("idProduct"), columns.indexOf("trend")];
  return { day: file.day, trends: new Map(rows.map((row) => row.split(",")).map((values) => [values[id]!, Number(values[trend])])) };
}
