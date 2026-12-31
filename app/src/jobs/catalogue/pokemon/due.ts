// Which sets are read today, once the first import is over (WU-10, steps 3 and 5).

/** As the two lists of TCGdex say. */
export type ListedSet = { id: string; cards: number; isItalian: boolean };
/** `isRecent`: out in the last six weeks, or not yet. `readAt` is when the last good reading of its cards started. */
export type SavedSet = { id: string; cards: number | null; hasItalian: boolean; isRecent: boolean; readAt: Date | undefined };

const MONTH = 30;

/**
 * The new ones and the ones that have changed, then the recent ones, then a few of the others. The recent ones are read every day, because the Italian names
 * and the products arrive later. The others once a month: the oldest reading first and a thirtieth each day, or all those of the first import would come
 * back on one day, with ten hours of requests. What was read well since the start of `today` is not read again.
 */
export function setsToRead(listed: ListedSet[], saved: SavedSet[], today: Date): string[] {
  const byId = new Map(saved.map((set) => [set.id, set]));
  const hasNews = ({ id, cards, isItalian }: ListedSet) => {
    const set = byId.get(id);
    return !set?.readAt || set.cards !== cards || (isItalian && !set.hasItalian);
  };
  const isReadToday = ({ readAt }: SavedSet) => readAt !== undefined && readAt >= today;
  const known = listed.flatMap(({ id }) => byId.get(id) ?? []);
  const others = known.filter(({ isRecent }) => !isRecent).sort((a, b) => Number(a.readAt ?? 0) - Number(b.readAt ?? 0));
  const left = Math.max(Math.ceil(others.length / MONTH) - others.filter(isReadToday).length, 0);
  return [...new Set([...listed.filter(hasNews), ...known.filter((set) => set.isRecent && !isReadToday(set)), ...others.filter((set) => !isReadToday(set)).slice(0, left)].map(({ id }) => id))];
}
