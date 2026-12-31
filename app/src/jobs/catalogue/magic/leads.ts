// Each language of a printing has its own id at Scryfall. When some ids lead somewhere else, this says which cards have to follow them.
import type { Merge } from "../merge.ts";

/** An id of Scryfall that is saved, and the printing to which it leads. */
export type Ref = { id: string; printingId: string; lang: string };
/** What has happened to an id: it leads to another printing, it is not of a card any more, or the card that takes its place is not saved yet. */
export type Fate = { to: string } | "gone" | "waits";

/**
 * `refs` has all the ids of each printing, and the ones without a fate are still good. A language moves with its id, unless another good id has the same one.
 * `left` are the printings without a good id: nobody lists them any more, and what is not in one of the languages that move follows the English one.
 */
export function movesOf(refs: Ref[], fates: ReadonlyMap<string, Fate>): { merges: Merge[]; left: string[] } {
  const merges: Merge[] = [];
  const left: string[] = [];
  for (const [from, ids] of Map.groupBy(refs, ({ printingId }) => printingId)) {
    const good = ids.filter(({ id }) => !fates.has(id));
    const targets = new Map<string, string>(); // by language, the English one first
    let waits = false;
    for (const { id, lang } of ids.toSorted((a, b) => Number(b.lang === "en") - Number(a.lang === "en"))) {
      const fate = fates.get(id);
      if (fate === "waits") waits = true;
      if (typeof fate === "object" && fate.to !== from && !targets.has(lang) && !good.some((other) => other.lang === lang)) targets.set(lang, fate.to);
    }
    if (good.length === 0) left.push(from);
    const [main] = targets.values();
    const isWhole = good.length === 0 && !waits && main !== undefined;
    if (!isWhole || new Set(targets.values()).size > 1) for (const [lang, to] of targets) merges.push({ from, to, lang });
    if (isWhole) merges.push({ from, to: main, lang: null });
  }
  return { merges, left };
}
