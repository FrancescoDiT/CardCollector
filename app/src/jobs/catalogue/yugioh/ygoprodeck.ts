// What YGOPRODeck answers. The files stay in DATA_DIR/sources/ygoprodeck, and the import reads them from there.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { source, type Source } from "../../http.ts";
import { plainText } from "./names.ts";

const API = "https://db.ygoprodeck.com/api/v7";

export type SourceSet = { set_name: string; set_code?: string; num_of_cards?: number; tcg_date?: string; set_image?: string };
export type SourcePrinting = { set_name: string; set_code: string; set_rarity?: string };
type Texts = { id: number; name: string; desc: string };
export type SourceCard = Texts & {
  humanReadableCardType: string;
  frameType: string;
  race?: string;
  attribute?: string | null;
  atk?: number | null;
  def?: number | null;
  level?: number | null;
  scale?: number;
  linkval?: number;
  archetype?: string;
  card_sets?: SourcePrinting[];
  card_images: { id: number; image_url: string; image_url_small: string }[];
  misc_info?: { konami_id?: number; beta_id?: number }[];
};
export type ItalianCard = Texts & { name_en: string };
export type Answers = { sets: SourceSet[]; cards: SourceCard[]; italian: ItalianCard[] };

/** Their limit is 20 requests in a second, then a block of one hour. */
export const ygoprodeck = (signal: AbortSignal) => source({ perSecond: 2, signal });

/** It changes with every correction of theirs, and is never an old answer. The others can be two days old. */
export async function versionOf(from: Source): Promise<string> {
  const [answer] = await from.json<{ database_version?: string }[]>(`${API}/checkDBVer.php`);
  if (!answer?.database_version) throw new Error("checkDBVer.php has no version");
  return answer.database_version;
}

// `misc=yes` adds the number of Konami. English is what they answer without a language, and it is an error to ask for it.
const FILES = { sets: "cardsets.php", cards: "cardinfo.php?misc=yes", italian: "cardinfo.php?language=it" } as const;
const pathOf = (name: string) => join(process.env.DATA_DIR!, "sources", "ygoprodeck", `${name}.json`);

export async function download(from: Source): Promise<void> {
  for (const [name, address] of Object.entries(FILES)) await from.save(`${API}/${address}`, pathOf(name));
}

export async function readAnswers(): Promise<Answers> {
  const read = async (name: string) => JSON.parse(await readFile(pathOf(name), "utf8"), (_, value: unknown) => (typeof value === "string" ? plainText(value) : value)) as unknown;
  const list = <T>(answer: unknown) => (Array.isArray(answer) ? answer : []) as T[];
  const data = async <T>(name: string) => list<T>(((await read(name)) as { data?: unknown } | null)?.data);
  return { sets: list(await read("sets")), cards: await data("cards"), italian: await data("italian") };
}
