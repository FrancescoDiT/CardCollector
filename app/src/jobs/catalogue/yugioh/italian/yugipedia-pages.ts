// The pages of Yugipedia: how they are asked, kept for 30 days in DATA_DIR/sources/yugipedia, and read.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { source, type Source } from "../../../http.ts";
import { dayOf } from "../../values.ts";
import { readable, templatesOf } from "./wikitext.ts";

const API = "https://yugipedia.com/api.php";
const KEPT = 30 * 24 * 60 * 60 * 1000;
/** Each set has two pages. A call can ask for 50, but the titles are in the address, which must not be too long. */
const SETS_IN_A_CALL = 10;

type Page = { id: number; title: string; text: string };
/** Null is a page that they do not have. It is not asked again before the others. */
export type SavedPages = { askedAt: string; set: Page | null; list: Page | null };
export type AskedSet = { setId: string; slug: string; name: string };

type Answer = {
  error?: { info: string };
  continue?: Record<string, string>;
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages: { pageid?: number; title: string; revisions?: { slots: { main: { content: string } } }[] }[];
  };
};

/** They allow one request in a second and want to know whom to write to. The code is public, so the contact is not here. */
export function yugipedia(signal: AbortSignal): Source {
  const contact = process.env.YUGIPEDIA_CONTACT?.trim();
  if (!contact) throw new Error("YUGIPEDIA_CONTACT is empty: Yugipedia wants an address or a page where it can write to who asks for its pages. Write it in .env");
  return source({ perSecond: 0.5, signal, contact });
}

const listOf = (name: string) => `Set Card Lists:${name} (TCG-IT)`;

async function ask(from: Source, titles: string[]): Promise<(title: string) => Page | null> {
  const pages = new Map<string, Page>();
  const names = new Map<string, string>();
  for (let more: Record<string, string> | undefined = {}; more; ) {
    const words = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1", format: "json", formatversion: "2", titles: titles.join("|"), ...more });
    const answer: Answer = await from.json<Answer>(`${API}?${words.toString()}`);
    if (!answer.query) throw new Error(`Yugipedia answered: ${answer.error?.info ?? "nothing"}`);
    for (const { from: asked, to } of [...(answer.query.normalized ?? []), ...(answer.query.redirects ?? [])]) names.set(asked, to);
    for (const { pageid: id, title, revisions } of answer.query.pages) if (id && revisions?.[0]) pages.set(title, { id, title, text: revisions[0].slots.main.content });
    more = answer.continue;
  }
  const last = (title: string) => names.get(title) ?? title;
  return (title) => pages.get(last(last(title))) ?? null; // first the way to write it, then where it has moved
}

const pathOf = (slug: string) => join(process.env.DATA_DIR!, "sources", "yugipedia", `${slug}.json`);

/** Null when there is no whole file. */
async function readPages(slug: string): Promise<SavedPages | null> {
  try {
    return JSON.parse(await readFile(pathOf(slug), "utf8")) as SavedPages;
  } catch {
    return null;
  }
}

/** The pages of these sets. Only the ones that are not saved, or that are older than 30 days, are asked, and each answer is saved at once. */
export async function pagesOf(from: Source, sets: readonly AskedSet[]): Promise<{ pages: Map<AskedSet, SavedPages>; asked: number }> {
  const pages = new Map<AskedSet, SavedPages>();
  const old: AskedSet[] = [];
  for (const set of sets) {
    const saved = await readPages(set.slug);
    if (saved && Date.now() - Date.parse(saved.askedAt) < KEPT) pages.set(set, saved);
    else old.push(set);
  }
  for (let i = 0; i < old.length; i += SETS_IN_A_CALL) {
    const some = old.slice(i, i + SETS_IN_A_CALL);
    const find = await ask(from, some.flatMap(({ name }) => [name, listOf(name)]));
    for (const set of some) {
      const answer: SavedPages = { askedAt: new Date().toISOString(), set: find(set.name), list: find(listOf(set.name)) };
      await mkdir(join(pathOf(set.slug), ".."), { recursive: true });
      await writeFile(`${pathOf(set.slug)}.partial`, JSON.stringify(answer));
      await rename(`${pathOf(set.slug)}.partial`, pathOf(set.slug));
      pages.set(set, answer);
    }
  }
  return { pages, asked: old.length };
}

// ---------- what is written in them ----------

export type ListRow = { code: string; card: string; rarity: string };

/** Their short words for the rarities, with the names of YGOPRODeck. The long ones are the same in both. */
const RARITIES: Record<string, string> = {
  c: "Common", sp: "Short Print", ssp: "Super Short Print", r: "Rare", sr: "Super Rare", ur: "Ultra Rare", utr: "Ultimate Rare", scr: "Secret Rare", uscr: "Ultra Secret Rare", gr: "Ghost Rare",
  escr: "Extra Secret Rare", pscr: "Prismatic Secret Rare", plscr: "Platinum Secret Rare", qcscr: "Quarter Century Secret Rare", "10000scr": "10000 Secret Rare", str: "Starlight Rare",
  altr: "Starlight Rare", cr: "Collector's Rare", plr: "Platinum Rare", gur: "Gold Rare", pgr: "Premium Gold Rare", gscr: "Gold Secret Rare", ggr: "Ghost/Gold Rare", sfr: "Starfoil Rare",
  shr: "Shatterfoil Rare", msr: "Mosaic Rare", npr: "Normal Parallel Rare", spr: "Super Parallel Rare", upr: "Ultra Parallel Rare", dnpr: "Duel Terminal Normal Parallel Rare",
  dnrpr: "Duel Terminal Normal Rare Parallel Rare", drpr: "Duel Terminal Rare Parallel Rare", dspr: "Duel Terminal Super Parallel Rare", dupr: "Duel Terminal Ultra Parallel Rare",
  urpr: "Ultra Rare (Pharaoh's Rare)",
};
const raritiesOf = (text = "") => text.split(",").map((one) => one.trim()).filter(Boolean).map((one) => RARITIES[one.toLowerCase()] ?? one);

/**
 * The rows of a list, `LDD-I003; Dark Magician; UR`, one for each rarity. A row without a rarity has the one of its list. What follows `//` are notes.
 * A list of cards without a code has nothing to read.
 */
export function rowsOfList(text: string): ListRow[] {
  return templatesOf(text, "set list").flatMap((values) => {
    if (values.get("options")?.toLowerCase().includes("noabbr")) return [];
    const usual = raritiesOf(values.get("rarities"));
    return (values.get("1") ?? "").split("\n").flatMap((line) => {
      const [code, card, rarities] = readable(line.split("//")[0]!).split(";").map((one) => one.trim());
      if (!code || !card) return [];
      const own = raritiesOf(rarities);
      return (own.length > 0 ? own : usual.length > 0 ? usual : ["Common"]).map((rarity) => ({ code, card, rarity }));
    });
  });
}

/** Only a whole day: "April 2026" is not one. */
function dayIn(text: string): string | null {
  const [, month, day, year] = /([A-Z][a-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(text) ?? [];
  const time = Date.parse(`${month} ${day}, ${year} UTC`);
  return Number.isNaN(time) ? null : dayOf(new Date(time).toISOString().slice(0, 10));
}

/** What comes before the numbers of the cards, when it is the same for all of them. */
function prefixOf(rows: readonly ListRow[]): string | null {
  const [prefix, ...others] = new Set(rows.map(({ code }) => /^[^-]+-\D*/.exec(code.replaceAll("?", ""))?.[0] ?? ""));
  return prefix && others.length === 0 ? prefix : null;
}

export function italianOf({ set, list }: SavedPages): { name: string | null; day: string | null; prefix: string | null } {
  const values = templatesOf(set?.text ?? "", "infobox set")[0] ?? new Map<string, string>();
  // One date can be of more versions: `fr/de/it_release_date`.
  const date = [...values].find(([key]) => key.endsWith("_release_date") && key.replace("_release_date", "").split("/").includes("it"))?.[1] ?? "";
  return { name: readable(values.get("it_name") ?? "") || null, day: dayIn(readable(date)), prefix: prefixOf(rowsOfList(list?.text ?? "")) };
}
