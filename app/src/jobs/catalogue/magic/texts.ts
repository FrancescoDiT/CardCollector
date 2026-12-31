// What is read in one row of Scryfall: the card, its names and its picture (WU-08, steps 5 to 7).
import type { SourceCard, SourceFace } from "./scryfall.ts";

const joined = (faces: SourceFace[], read: (face: SourceFace) => string | undefined, between = " // ") => faces.map((face) => read(face) ?? "").join(between);
const BETWEEN_TEXTS = "\n//\n";
/** A card that can be turned has the same one on both sides, so one side is enough. In such a row the name is written twice: "Terror // Terror". */
const isTwice = ({ layout }: SourceCard) => layout === "reversible_card";
const facesOf = (row: SourceCard): SourceFace[] => (row.card_faces?.length ? (isTwice(row) ? row.card_faces.slice(0, 1) : row.card_faces) : [row]);

/** The same in every reprint. A card that can be turned has it only on its faces. */
export function oracleOf(row: SourceCard): string {
  const id = row.oracle_id ?? row.card_faces?.[0]?.oracle_id;
  if (!id) throw new Error(`the card ${row.id} has no oracle_id`);
  return id;
}

export type Card = { oracle: string; name: string; type: string | null; text: string | null; attributes: object };
export function cardOf(row: SourceCard): Card {
  const faces = facesOf(row);
  const from = isTwice(row) ? { ...row, ...faces[0]! } : row;
  const texts = joined(faces, (face) => face.oracle_text, BETWEEN_TEXTS);
  const all = {
    oracle_id: oracleOf(row), layout: row.layout, mana_cost: from.mana_cost, mana_value: from.cmc, colors: from.colors, color_identity: row.color_identity, keywords: row.keywords,
    power: from.power, toughness: from.toughness, legalities: row.legalities,
    faces: faces.length < 2 ? undefined : faces.map(({ name, type_line, mana_cost, colors, power, toughness }) => ({ name, type_line, mana_cost, colors, power, toughness })),
  };
  return {
    oracle: all.oracle_id, name: from.name, type: from.type_line ?? null,
    text: faces.some((face) => face.oracle_text) ? texts : null,
    attributes: all,
  };
}

export type ItalianText = { name: string; type: string | null; text: string | null; /** A name, a type or a text in English, where the source has no Italian one. */ missing: number; hasEveryName: boolean };
/** Null when no face has an Italian name. A face without one keeps the English one, and so do its type and its text when another face has them. */
export function italianOf(row: SourceCard): ItalianText | null {
  const faces = facesOf(row);
  if (!faces.some((face) => face.printed_name)) return null;
  const type = faces.some((face) => face.printed_type_line) ? joined(faces, (face) => face.printed_type_line || face.type_line) : null;
  const text = faces.some((face) => face.printed_text) ? joined(faces, (face) => face.printed_text || face.oracle_text, BETWEEN_TEXTS) : null;
  return {
    name: joined(faces, (face) => face.printed_name || face.name), type, text,
    missing: faces.filter((face) => !face.printed_type_line).length + faces.filter((face) => face.oracle_text && !face.printed_text).length,
    hasEveryName: faces.every((face) => face.printed_name),
  };
}

/** What is on the card in place of its English name: the Italian one, or the one of another story, as "Godzilla, King of the Monsters". */
export function printedNameOf(row: SourceCard): string | null {
  const nameOf = (face: SourceFace) => face.printed_name || face.flavor_name || null;
  const faces = row.card_faces ?? [];
  // Both sides of a card that can be turned usually have the same one: "Optimus Prime", once.
  return nameOf(row) ?? (faces.some(nameOf) ? [...new Set(faces.map((face) => nameOf(face) ?? face.name))].join(" // ") : null);
}

/** Null when there is no picture of this card in this language: then the app shows the English one, or none. */
export function pictureOf(row: SourceCard): string | null {
  if (row.image_status === "missing" || (row.lang !== "en" && row.image_status === "placeholder")) return null;
  return (row.image_uris ?? row.card_faces?.[0]?.image_uris)?.grid ?? null;
}
