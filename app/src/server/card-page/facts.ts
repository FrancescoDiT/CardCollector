// What only one game has, read from the type and from the `attributes` of a card (docs/context/03-converged-schema.md, "Game-specific fields in JSONB").
// Without database. What a source does not give is null, and the page has no line for it.
import "server-only";
import type { z } from "zod";
import type { Facts } from "@/contracts/card-page.ts";
import type { Game } from "@/contracts/values.ts";

export type Attributes = Record<string, unknown>;

/** A text. An empty one is as if it was not there: Scryfall writes one for the cost of a land. */
const text = (value: unknown) => (typeof value === "string" && value.trim() !== "" ? value : null);
/** An attack or a defence. The source writes -1 for the "?". */
const points = (value: unknown) => (typeof value === "number" ? (value < 0 ? "?" : String(value)) : null);

/** A Link monster has a level of zero beside its number. The levels of an Xyz monster are ranks. */
function levelOf({ level, link, frame }: Attributes) {
  if (typeof link === "number") return { kind: "link", value: link } as const;
  if (typeof level !== "number") return null;
  return { kind: typeof frame === "string" && frame.startsWith("xyz") ? "rank" : "level", value: level } as const;
}

export function factsOf(game: z.output<typeof Game>, type: string | null, attributes: Attributes): z.input<typeof Facts> {
  const of = (key: string) => text(attributes[key]);
  if (game === "yugioh") {
    const { atk, def, link } = attributes;
    return {
      game, type: text(type), race: of("race"), attribute: of("attribute"), level: levelOf(attributes), attack: points(atk),
      defence: typeof link === "number" ? null : points(def),
    };
  }
  if (game === "pokemon") {
    const { hp, types } = attributes;
    // A Trainer and an Energy have none, and the source writes zero.
    return { game, type: text(type), stage: of("stage"), hp: typeof hp === "number" && hp > 0 ? hp : null, energies: Array.isArray(types) ? types.filter((one) => text(one)) : [] };
  }
  // A card with two faces has these only on its faces.
  const [front] = (Array.isArray(attributes.faces) ? attributes.faces : []) as (Attributes | undefined)[];
  const ofFront = (key: string) => of(key) ?? text(front?.[key]);
  return { game, type: text(type), manaCost: ofFront("mana_cost"), power: ofFront("power"), toughness: ofFront("toughness") };
}
