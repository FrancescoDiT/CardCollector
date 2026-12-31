// Files that are imported with the real operations, and the cards that only the tests of the import need.
import type { z } from "zod";
import type * as contracts from "@/contracts/imports.ts";
import * as imports from "@/server/imports/imports.ts";
import type { Viewer } from "@/server/session.ts";
import { addCards, version } from "./cards.ts";
import { call, done } from "./help.ts";

export type Draft = z.output<typeof contracts.ImportDraft>;
export type Row = z.output<typeof contracts.ImportRow>;
type Show = NonNullable<z.input<typeof contracts.rows.input>["show"]>;

export const post = (body: BodyInit, signal?: AbortSignal) => new Request("http://localhost/api/import", { method: "POST", body, signal });
export const upload = (who: Viewer, body: BodyInit, rest: Partial<z.input<typeof contracts.upload.input>> = {}) => imports.upload(who, { fileName: "cards.csv", ...rest }, post(body));
export const open = async (who: Viewer, text: string, rest?: Parameters<typeof upload>[2]) => done(await upload(who, text, rest)).data as Draft;
export const draftNow = async (who: Viewer) => done(await imports.draft(who, {})).data.draft as Draft | null;
export const page = async (who: Viewer, { draftId }: Draft, show: Show = "all", page = 1) => done(await imports.rows(who, { draftId, show, page })).data as { items: Row[]; page: number; pages: number; total: number };
export const rowsIn = async (who: Viewer, draft: Draft, show?: Show) => (await page(who, draft, show)).items;
export const choose = async (who: Viewer, { draftId }: Draft, line: number, printingId: string | null) => done(await imports.chooseCard(who, call({ draftId, line, printingId }))).data;
export const confirm = (who: Viewer, { draftId, turn }: Pick<Draft, "draftId" | "turn">) => imports.confirm(who, call({ draftId, turn }));

/** A row in one word: its state, or the reason of the doubt, and the cards with their rarity. */
export const told = ({ state, printing, doubt }: Row) =>
  doubt ? `${doubt.reason}: ${doubt.cards.map(({ code, rarity }) => `${code} ${rarity}`).join(", ")}` : printing ? `${state}: ${printing.set.code} ${printing.name.text} ${printing.number}` : state;

const DARK_MAGICIAN = { name: "Dark Magician", rarity: "Ultra Rare" };
const old = { unlimited: 1, first: 2 };
const plain = { normal: 1 };

/** The cards with which the first trials of the import were wrong (WU-52, step 4). The numbers of the Italian expansions are of other cards than the English ones. */
export async function addHardCards() {
  await addCards(
    { game: "yugioh", code: "LOB", slug: "legend-of-blue-eyes-white-dragon", name: "Legend of Blue Eyes White Dragon", released: "2002-03-08", cards: [
      { number: "LOB-E003", ...DARK_MAGICIAN, itCode: "LDD-I003", versions: old }, { number: "LOB-003", name: "Flame Swordsman", rarity: "Super Rare", versions: old },
      { number: "LOB-E026", name: "Root Water", rarity: "Common", itCode: "LDD-I026", versions: old }, { number: "LOB-026", name: "Hinotama Soul", rarity: "Common", versions: old },
    ] },
    { game: "yugioh", code: "LOB", slug: "legend-of-blue-eyes-white-dragon-25th", name: "Legend of Blue Eyes White Dragon (25th Anniversary Edition)", it: "La Leggenda del Drago Bianco Occhi Blu",
      itCode: "LOB-IT", released: "2023-04-20", cards: [{ number: "LOB-EN040", name: "Dark Hole", rarity: "Super Rare", versions: old }] },
    { game: "yugioh", code: "ABPF", slug: "absolute-powerforce", name: "Absolute Powerforce", it: "Forza Assoluta", itCode: "ABPF-ITSE", released: "2010-02-16", cards: [
      { number: "ABPF-ENSE1", name: "Dandylion", rarity: "Super Rare", itCode: "ABPF-ITSE1", versions: { limited: 3 } }, { number: "ABPF-EN001", name: "Unicycular", rarity: "Common", itCode: "ABPF-IT001", versions: old },
    ] },
    { game: "yugioh", code: "SDK", slug: "starter-deck-kaiba", name: "Starter Deck: Kaiba", it: "Mazzo Introduttivo: Kaiba", itCode: "MIK-I", released: "2002-03-29", cards: [
      { number: "SDK-E022", name: "Ryu-Kishin Powered", rarity: "Common", itCode: "MIK-I022", versions: old }, { number: "SDK-022", name: "Dark Hole", rarity: "Common", versions: old },
    ] },
    { game: "yugioh", code: "MRD", slug: "metal-raiders", name: "Metal Raiders", released: "2002-06-26", cards: [
      { number: "MRD-126", name: "Barrel Dragon", rarity: "Ultra Rare", versions: old }, { number: "MRD-090", name: "Mystical Sand", rarity: "Common", versions: old },
    ] },
    { game: "magic", code: "mrd", slug: "mrd", name: "Mirrodin", released: "2003-10-02", cards: [{ number: "126", name: "One Dozen Eyes", rarity: "Uncommon", versions: plain }] },
    { game: "magic", code: "plst", slug: "plst", name: "The List", released: "2020-09-26", cards: [{ number: "MRD-90", name: "Fiery Gambit", rarity: "Rare", versions: plain }] },
    { game: "magic", code: "khm", slug: "khm", name: "Kaldheim", released: "2021-02-05", cards: [{ number: "380", name: "Starnheim Aspirant", rarity: "Uncommon", versions: plain }] },
    { game: "pokemon", code: "JTG", slug: "sv09", name: "Journey Together", it: "Avventure Insieme", released: "2025-03-28", official: 159, cards: [
      { number: "030", name: "Reshiram ex", rarity: "Double rare", versions: { holo: 5, "holo jumbo": 6, "holo set-logo|cosmos": 7 } },
    ] },
  );
}

export const printingOf = async (...which: Parameters<typeof version>) => (await version(...which)).printingId;
