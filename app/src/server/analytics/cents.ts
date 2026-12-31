// Amounts already in the currency of the person, in whole cents. A difference shown beside its two amounts is the one of the two written amounts (WU-51, step 2).
import "server-only";

export const cents = (amount: string) => Math.round(Number(amount) * 100);
export const written = (cents: number) => (cents / 100).toFixed(2);

/** A change as a part of what was there before. Null when there was nothing. */
export const ratioOf = (change: number, before: number) => (before > 0 ? change / before : null);

/** Over a start of a few euro a percentage says nothing, so from ten times as much on there is none. */
export function growthOf(change: number, before: number) {
  const ratio = ratioOf(change, before);
  return ratio !== null && ratio < 10 ? ratio : null;
}
