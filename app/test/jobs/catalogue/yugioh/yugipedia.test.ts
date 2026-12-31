// The Italian data of Yugipedia, from invented pages (WU-09, steps 7 and 8).
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { readYugipedia } from "@/jobs/catalogue/yugioh/italian/yugipedia.ts";
import { alone } from "@/jobs/context.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner, withoutCards } from "../../../server/cards.ts";
import { everything } from "../everything.ts";
import { importAnswers, printings, running } from "./answers.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
beforeEach(async () => {
  await withoutCards();
  await rm(folder, { recursive: true, force: true });
  vi.stubEnv("YUGIPEDIA_CONTACT", "https://example.com/about");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => vi.unstubAllGlobals());

const folder = join(process.env.DATA_DIR!, "sources", "yugipedia");
const month = (n: number) => new Date(Date.now() + n * 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

type Request = { titles: string[]; more: string | null; agent: string };
/** Answers as the wiki does: with the pages in another order, a title written in another way, and one that has moved. */
function wiki(pages: Record<string, string>, moved: Record<string, string> = {}, inTwo = false): Request[] {
  const asked: Request[] = [];
  vi.stubGlobal("fetch", async (address: string, { headers }: { headers: Record<string, string> }) => {
    const { origin, pathname, searchParams: words } = new URL(address);
    expect([origin + pathname, words.get("action"), words.get("redirects")]).toEqual(["https://yugipedia.com/api.php", "query", "1"]);
    const titles = words.get("titles")!.split("|");
    asked.push({ titles, more: words.get("rvcontinue"), agent: headers["User-Agent"]! });
    const last = titles.map((title) => moved[title] ?? title);
    const answers = [...new Set(last)].reverse().map((title, i) => {
      const text = pages[title];
      const isLate = inTwo && (i % 2 === 0) !== (words.get("rvcontinue") === null);
      return { title, ...(text === undefined ? { missing: true } : { pageid: 100 + Object.keys(pages).indexOf(title), ...(!isLate && { revisions: [{ slots: { main: { content: text } } }] }) }) };
    });
    return Response.json({ ...(inTwo && !words.get("rvcontinue") && { continue: { rvcontinue: "x", continue: "||" } }), query: { redirects: titles.filter((one) => moved[one]).map((from) => ({ from, to: moved[from] })), pages: answers } });
  });
  return asked;
}

const run = () => alone(running, readYugipedia);
const log = async () => (await sql<{ job: string; status: string; error: string | null; stats: Record<string, unknown> }>`
  SELECT job, status, error, stats FROM ingest.sync_run JOIN ingest.source USING (source_id) WHERE code = 'yugipedia' ORDER BY sync_run_id`.execute(db)).rows;
const codes = async () => Object.fromEntries((await printings()).map(({ code, rarity, itCode }) => [`${code} ${rarity}`, itCode]));

const CATALOGUE = {
  sets: [
    { set_name: "New Set", set_code: "NEW", num_of_cards: 1, tcg_date: month(-1) },
    { set_name: "Old Set", set_code: "OLD", num_of_cards: 1, tcg_date: "2020-01-01" },
    { set_name: "Next Set", set_code: "NXT", num_of_cards: 1, tcg_date: month(2) },
    { set_name: "Without Pages", set_code: "NOT", num_of_cards: 1 },
  ],
  cards: [
    { id: 1, name: "Infinite Impermanence", printings: [["New Set", "NEW-ENS21", "New"], ["New Set", "NEW-ENL27", "Common"]] as [string, string, string][] },
    { id: 2, name: "Dark Magician", printings: [["New Set", "NEW-EN001", "Ultra Rare"], ["New Set", "NEW-EN001", "Quarter Century Secret Rare"], ["Old Set", "OLD-005", "Ultra Rare"], ["Old Set", "OLD-E003", "Ultra Rare"]] as [string, string, string][] },
    { id: 3, name: "#Hashtag & \"Friends\"", printings: [["New Set", "NEW-EN002", "2"], ["Next Set", "NXT-EN001", "Common"]] as [string, string, string][] },
    { id: 4, name: "Token", printings: [["New Set", "NEW-EN003", "Super Rare"], ["Old Set", "OLD-EN009", "Common"], ["Without Pages", "NOT-EN001", "Common"]] as [string, string, string][] },
  ],
};
const NEW_LIST = `{{Set page header|region=IT}}
{{Set list|region=IT|rarities=Common|<!-- a note with }} and | -->
NEW-ITS21; Infinite Impermanence
NEW-ITL27; Infinite Impermanence; C
NEW-IT001; Dark Magician; UR, Quarter Century Secret Rare
NEW-IT002; Hashtag & "Friends"; ScR // printed-name::{{ruby|a|b}}
NEW-IT003; Token (card); [[Super Rare|SR]]
NEW-IT004; Token (card); UtR
NEW-IT005; Somebody Else; C
NEW-IT???; Dark Magician; ScR
}}`;
const PAGES: Record<string, string> = {
  "New Set": `{{Infobox set\n| en_name = New Set\n| it_name = {{ruby|Nuovo|x}} [[Set|insieme]]<ref>a book</ref>\n| en_release_date = [[March 8]], [[2026]]\n| fr/de/it_release_date = September 12, 2026\n}}\nWords.`,
  "Set Card Lists:New Set (TCG-IT)": NEW_LIST,
  "Old Set": "{{infobox set|it_name=Vecchio|it_release_date=June 2020}}",
  "Set Card Lists:Old Set (TCG-IT)": "{{Set list|region=IT|rarities=UR|\nOLD-I003; Dark Magician\nOLDX-I009; Token; C\n}}",
  "Next Set (TCG)": "{{Infobox set\n| en_name = Next Set\n}}",
  "Set Card Lists:Next Set (TCG-IT)": "{{Set list|region=IT|\nNXT-IT???; Hashtag & \"Friends\"\n}}",
};
const MOVED = { "Next Set": "Next Set (TCG)" };

test("does not ask anything without a contact, and says what is missing", async () => {
  await importAnswers(CATALOGUE);
  const asked = wiki(PAGES);
  for (const contact of [undefined, "", "  "]) {
    vi.stubEnv("YUGIPEDIA_CONTACT", contact);
    let failed = false;
    await alone(running, async (context) => {
      await readYugipedia(context);
      failed = context.failed;
    });
    expect(failed).toBe(true);
  }
  expect(await log()).toEqual(Array(3).fill({ job: "sets", status: "failed", error: expect.stringMatching(/^YUGIPEDIA_CONTACT is empty/), stats: {} }));
  expect(asked).toEqual([]);
});

test("writes a code only when one printing fits, and asks a page again only after a month", async () => {
  await importAnswers(CATALOGUE);
  const asked = wiki(PAGES, MOVED);
  await run();
  expect(asked).toEqual([{ agent: "cardcollector/0.1 (https://example.com/about)", more: null, titles: ["Without Pages", "Next Set", "New Set", "Old Set"].flatMap((name) => [name, `Set Card Lists:${name} (TCG-IT)`]) }]);

  const written = {
    "NEW-EN001 Quarter Century Secret Rare": "NEW-IT001", "NEW-EN001 Ultra Rare": "NEW-IT001", "NEW-EN002 unknown": "NEW-IT002", "NEW-EN003 Super Rare": "NEW-IT003", "NEW-ENL27 Common": null, "NEW-ENS21 unknown": null,
    "NOT-EN001 Common": null, "NXT-EN001 Common": null, "OLD-005 Ultra Rare": null, "OLD-E003 Ultra Rare": null, "OLD-EN009 Common": "OLDX-I009",
  };
  expect(await codes()).toEqual(written);
  const { rows: names } = await sql`SELECT slug, i.name, local_code AS prefix, i.released_on AS day FROM catalog.card_set_i18n i JOIN catalog.card_set USING (set_id) ORDER BY slug COLLATE "C"`.execute(db);
  expect(names).toEqual([{ slug: "new-set", name: "Nuovo insieme", prefix: null, day: "2026-09-12" }, { slug: "old-set", name: "Vecchio", prefix: null, day: null }]);
  const rows = [
    { job: "sets", status: "ok", error: null, stats: { sets: 4, asked: 4, italian: 2, written: 2, without_italian_name: ["Next Set"] } },
    { job: "cards", status: "ok", error: null, stats: {
      lists: 3, printings: 5, codes_written: 5, search: expect.any(Number),
      not_linked: {
        "two codes for one printing": ["New Set: NEW-ITS21 Infinite Impermanence, Common", "New Set: NEW-ITL27 Infinite Impermanence, Common"], "no printing with that rarity": ["New Set: NEW-IT004 Token (card), Ultimate Rare"],
        "the card is not in the set": ["New Set: NEW-IT005 Somebody Else, Common"], "more than one printing": ["Old Set: OLD-I003 Dark Magician, Ultra Rare"],
      } } },
  ];
  expect(await log()).toEqual(rows);

  // The same day: no request. The old set has a code now, so it is not read any more.
  const before = await everything();
  await run();
  expect(asked).toHaveLength(1);
  expect(await everything()).toEqual(before);
  expect((await log())[2]).toMatchObject({ status: "ok", stats: { sets: 3, asked: 0, written: 0 } });

  // The answers are there and the codes are not: they are written without a request.
  await asOwner((owner) => owner.query("DELETE FROM catalog.printing_i18n WHERE lang_code = 'it'; DELETE FROM catalog.card_set_i18n; DELETE FROM catalog.set_ref"));
  await run();
  expect(asked).toHaveLength(1);
  expect(await codes()).toEqual(written);

  // A month later only the pages of that set are asked.
  const path = join(folder, "new-set.json");
  const saved = JSON.parse(await readFile(path, "utf8")) as object;
  await writeFile(path, JSON.stringify({ ...saved, askedAt: `${month(-1.1)}T00:00:00Z` }));
  wiki({ ...PAGES, "Set Card Lists:New Set (TCG-IT)": NEW_LIST.replace("NEW-ITS21; Infinite Impermanence\n", "") }, MOVED);
  await run();
  expect((await log()).at(-2)).toMatchObject({ stats: { asked: 1 } });
  expect(await codes()).toEqual({ ...written, "NEW-ENL27 Common": "NEW-ITL27" });
  expect((await readdir(folder)).sort()).toEqual(["new-set.json", "next-set.json", "old-set.json", "without-pages.json"]);
});

test("an answer in two parts is put together", async () => {
  await importAnswers({ cards: [{ id: 4, name: "Token", printings: [["New Set", "NEW-EN003", "Super Rare"]] }] });
  const asked = wiki(PAGES, {}, true);
  await run();
  expect(asked.map(({ more }) => more)).toEqual([null, "x"]);
  expect(await codes()).toEqual({ "NEW-EN003 Super Rare": "NEW-IT003" });
}, 10_000);

test("an answer that is an error stops the reading before the codes, and what was saved stays", async () => {
  await importAnswers(CATALOGUE);
  vi.stubGlobal("fetch", async () => Response.json({ error: { code: "maxlag", info: "too busy" } }));
  await run();
  expect(await log()).toMatchObject([{ job: "sets", status: "failed", error: "Yugipedia answered: too busy" }]);
  expect(await codes()).toMatchObject({ "NEW-EN003 Super Rare": null });
});
