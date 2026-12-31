// Fills the evenings that have no saved value, without the database (WU-51, step 5).
import "server-only";
import type { GameCode } from "./owned.ts";
import { eachDay } from "./period.ts";

/** A row of `portfolio.value_daily`, in cents of euro. `cents` is null when none of its copies had a price. */
export type Saved = { game: GameCode; day: string; cents: number | null };
/** The copies that came in less the ones that left, on one day. */
export type Moved = { game: GameCode; day: string; delta: number };

/** One game on one evening. `cents` is null when there were copies and no price is known, and zero without copies. */
export type Evening = { owned: boolean; cents: number | null };
type Evenings = Map<string, Partial<Record<GameCode, Evening>>>;

const NONE: Evening = { owned: false, cents: 0 };

type Asked = {
  start: string;
  to: string;
  games: readonly GameCode[];
  /** The rows from `start` on. */
  saved: readonly Saved[];
  /** All the movements up to `to`, only when some evenings wait. */
  moved: readonly Moved[];
  /** The first day that the daily program still has to compute. */
  waitingFrom: string | null;
};

/**
 * Every evening from `start` to `to`. The saved ones stay as they are. Before `waitingFrom` a game without a row had no copies. After it, a game that had copies takes the
 * evening before, and when it had none then either, its copies count as copies without a price until the daily program has passed.
 */
export function eveningsOf({ start, to, games, saved, moved, waitingFrom }: Asked): Evenings {
  const days = eachDay(start, to);
  const evenings: Evenings = new Map(days.map((day) => [day, {}]));
  for (const game of games) {
    const rows = new Map(saved.filter((row) => row.game === game).map(({ day, cents }) => [day, cents]));
    const changes = moved.filter((row) => row.game === game);
    const changed = Map.groupBy(changes, ({ day }) => day);
    const sum = (some: readonly Moved[] = []) => some.reduce((copies, { delta }) => copies + delta, 0);
    let copies = sum(changes.filter(({ day }) => day < start));
    let before = NONE;
    for (const day of days) {
      const hadCopies = copies > 0;
      copies += sum(changed.get(day));
      const row = rows.get(day);
      if (row !== undefined) before = { owned: true, cents: row };
      else if (waitingFrom === null || day < waitingFrom || copies === 0) before = NONE;
      else before = { owned: true, cents: hadCopies && before.owned ? before.cents : null };
      evenings.get(day)![game] = before;
    }
  }
  return evenings;
}

/** A rate has eight decimals in the database. */
const ONE = 100_000_000n;

/**
 * Some games together, in the currency of the rate, added up in euro and then rounded once as the database does. A number of JavaScript would lose half a cent now and then.
 * Null without a rate, and when there were copies and none had a price. Zero only without copies.
 */
export function valueIn(games: readonly Evening[], rate: string | null): string | null {
  const owned = games.filter((game) => game.owned);
  if (rate === null || (owned.length > 0 && owned.every(({ cents }) => cents === null))) return null;
  const euro = BigInt(owned.reduce((sum, { cents }) => sum + (cents ?? 0), 0));
  const digits = ((euro * BigInt(rate.replace(".", "")) + ONE / 2n) / ONE).toString().padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
