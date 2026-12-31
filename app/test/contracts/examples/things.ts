// The sets, the cards and the versions that the examples share, as they are in the answers for a person who reads Italian.

import type { z } from "zod";
import type { PrintingBrief, SetBrief, Version } from "../../../src/contracts/cards-in-common.ts";

type Set = z.input<typeof SetBrief>;
type Printing = z.input<typeof PrintingBrief>;
type OneVersion = z.input<typeof Version>;

export const legend: Set = {
  setId: "311", game: "yugioh", code: "LOB", name: { text: "Legend of Blue Eyes White Dragon", lang: "en" }, releasedOn: "2002-03-08", symbol: false,
};
export const pokemon151: Set = { setId: "1217", game: "pokemon", code: "MEW", name: { text: "151", lang: "it" }, releasedOn: "2023-09-22", symbol: true };
export const finalFantasy: Set = {
  setId: "640", game: "magic", code: "FIN", name: { text: "FINAL FANTASY", lang: "it" }, releasedOn: "2025-06-13", symbol: true,
};

/** It has two versions, and an Italian code of its own. */
export const dragon: Printing = {
  printingId: "40211", cardId: "8120", game: "yugioh", name: { text: "Drago Bianco Occhi Blu", lang: "it" }, set: legend, number: "LOB-001", code: "LDD-I001",
  rarity: { code: "UR", name: "Ultra Rare", tier: 4 }, picture: { lang: "it" },
};
export const magician: Printing = {
  printingId: "40217", cardId: "8126", game: "yugioh", name: { text: "Mago Nero", lang: "it" }, set: legend, number: "LOB-005", code: "LDD-I005",
  rarity: { code: "UR", name: "Ultra Rare", tier: 4 }, picture: { lang: "en" },
};
export const charizard: Printing = {
  printingId: "98604", cardId: "30115", game: "pokemon", name: { text: "Charizard-ex", lang: "it" }, set: pokemon151, number: "199/165", code: "MEW 199/165",
  rarity: { code: "special-illustration-rare", name: "Special Illustration Rare", tier: 5 }, picture: { lang: "it" },
};
export const dragonite: Printing = {
  printingId: "98411", cardId: "61044", game: "pokemon", name: { text: "Dragonite", lang: "it" }, set: pokemon151, number: "149/165", code: "MEW 149/165",
  rarity: { code: "rare", name: "Rare", tier: 3 }, picture: { lang: "it" },
};
/** The source has no Italian name for it. */
export const sephiroth: Printing = {
  printingId: "31877", cardId: "20115", game: "magic", name: { text: "Sephiroth, Fabled SOLDIER", lang: "en" }, set: finalFantasy, number: "115", code: "FIN 115",
  rarity: { code: "mythic", name: "Mythic Rare", tier: 4 }, picture: { lang: "en" },
};

/** The two versions of the dragon. */
export const unlimited: OneVersion = { variantId: "71403", finish: "normal", edition: "unlimited", detail: "", size: "standard" };
export const firstEdition: OneVersion = { variantId: "71402", finish: "normal", edition: "first", detail: "", size: "standard" };
/** The only version of Charizard, and the foil one of Sephiroth. */
export const holo: OneVersion = { variantId: "190233", finish: "holo", edition: "none", detail: "", size: "standard" };
export const foil: OneVersion = { variantId: "60412", finish: "foil", edition: "none", detail: "", size: "standard" };

/** Two collections, two places and a custom set, in few words. */
export const favourites = { collectionId: "3", name: "Preferite", hue: 230 };
export const inLegend = { collectionId: "7", name: "La prima", hue: 45 };
export const box = { placeId: "2", name: "Scatola 1", kind: "box" as const };
export const blueBinder = { placeId: "4", name: "Raccoglitore blu", kind: "binder" as const };
export const dragons = { customSetId: "2", name: "Draghi", games: ["yugioh" as const, "pokemon" as const] };
