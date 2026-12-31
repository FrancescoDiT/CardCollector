// What to do with a line of the quick entry once the cards of its code are known. Nothing here asks the server.
import type { byCode } from "@/contracts/catalogue.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { Scope } from "@/lib/game.ts";
import { lettersOf, versionFor, withRarity, type QuickLine } from "@/lib/quick-entry.ts";

export type Cards = OutputOf<typeof byCode>;
export type Card = Cards["cards"][number];

export type Verdict =
  | { kind: "add"; card: Card; version: Card["versions"][number] }
  /** The person chooses the card: the code has more of them, or its card is of a game that is not the chosen one. */
  | { kind: "choose"; cards: Card[]; why: "manyRarities" | "manyCards" | "otherGame" }
  | { kind: "wrong"; why: "noNumber" | "unknownSet" | "unknownNumber" | "wrongDay" | "futureDay" | "early" }
  | { kind: "wrong"; why: "unknownWords"; words: string[] }
  | { kind: "wrong"; why: "noVersion"; card: Card };

const DAYS = { unknown: "wrongDay", future: "futureDay", early: "early" } as const;

/** `chosen` is the card that the person has pressed. */
export function judge({ code, rest, wrongDay, ...line }: QuickLine, { knownSet, cards }: Cards, game: Scope, chosen?: Card): Verdict {
  if (code === null) return { kind: "wrong", why: "noNumber" };
  if (cards.length === 0) return { kind: "wrong", why: !knownSet ? "unknownSet" : code.number === null ? "noNumber" : "unknownNumber" };
  if (wrongDay) return { kind: "wrong", why: DAYS[wrongDay] };
  const here = game === null ? cards : cards.filter((card) => card.game === game);
  const { cards: fitting, unknown } = withRarity(chosen ? [chosen] : here.length > 0 ? here : cards, chosen ? [] : rest);
  if (unknown.length > 0) return { kind: "wrong", why: "unknownWords", words: unknown };
  if (!chosen && here.length === 0) return { kind: "choose", cards: fitting, why: "otherGame" };
  if (fitting.length > 1) return { kind: "choose", cards: fitting, why: fitting.every(({ cardId }) => cardId === fitting[0]!.cardId) ? "manyRarities" : "manyCards" };
  const card = fitting[0]!;
  const version = versionFor(card.versions, line);
  return version ? { kind: "add", card, version } : { kind: "wrong", why: "noVersion", card };
}

/** The language that a Yu-Gi-Oh! code says, "LOB-IT005". */
export const languageOfCode = ({ code }: QuickLine, { game }: Pick<Card, "game">) => (game === "yugioh" && code?.number ? lettersOf(code.number).lang : null);
