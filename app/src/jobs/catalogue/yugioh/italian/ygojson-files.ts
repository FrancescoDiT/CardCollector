// The files of YGOJSON (MIT licence): one for each set, all in one archive that stays in DATA_DIR/sources/ygojson.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Source } from "../../../http.ts";
import { unzip } from "./zip.ts";

const ARCHIVE = "https://github.com/iconmaster5326/YGOJSON/releases/download/v1/individual.zip";

type Locale = { language: string; prefix?: string; date?: string };
export type YgojsonCard = { /** One card with one rarity, the same in every version of the set. */ id: string; suffix?: string; rarity: string };
export type YgojsonSet = {
  id: string;
  name: { en?: string; it?: string };
  /** The title and the number of the page of the set. */
  externalIDs: { yugipedia?: { name: string; id: number } };
  locales?: Record<string, Locale>;
  contents: { locales?: string[]; editions?: string[]; cards: YgojsonCard[] }[];
};
export type Ygojson = { /** When the files were made. */ day: string; /** The sets that have an Italian or an English version. */ sets: YgojsonSet[] };

/** They are read only once, so the archive is not asked again when it is there. */
export async function readYgojson(from: Source): Promise<Ygojson> {
  const path = join(process.env.DATA_DIR!, "sources", "ygojson", "individual.zip");
  if (!existsSync(path)) await from.save(ARCHIVE, path);
  const sets: YgojsonSet[] = [];
  let day = "";
  for (const [name, content] of unzip(await readFile(path), (one) => /^(meta|sets\/.+)\.json$/.test(one))) {
    const file: unknown = JSON.parse(content.toString("utf8"));
    if (name === "meta.json") day = (file as { lastYugipediaRead: string }).lastYugipediaRead.slice(0, 10);
    else if (Object.values((file as YgojsonSet).locales ?? {}).some(({ language }) => language === "it" || language === "en")) sets.push(file as YgojsonSet);
  }
  if (!day || !sets.some(({ locales }) => locales?.it)) throw new Error("the archive of YGOJSON has no day or no Italian set");
  return { day, sets };
}
