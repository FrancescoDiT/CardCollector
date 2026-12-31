// What the sources answer, ready to be saved.

/** Null when it is not a day: one wrong date must not stop an import. */
export function dayOf(text: string | null | undefined): string | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text) ? text : null; // the 30th of February is not one
}

/** Without the fields that say nothing. */
export const present = (all: object): object => Object.fromEntries(Object.entries(all).filter(([, value]) => value !== null && value !== undefined && value !== ""));
