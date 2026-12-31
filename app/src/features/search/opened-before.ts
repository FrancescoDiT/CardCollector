// The last things opened from the search. The browser keeps only their kind and their number, and the server says what they are now.
import { opened } from "@/contracts/catalogue.ts";
import type { InputOf } from "@/contracts/core.ts";
import { whoIsHere } from "@/lib/calls.ts";

const MOST = 5;
/** Each person who uses this browser has their own. */
const place = () => `cardcollector-opened-${whoIsHere()}`;

/** Keys as "card:31" and "page:/sets", the newest first. */
export function openedBefore(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(place()) ?? "[]");
    return Array.isArray(kept) ? kept.filter((key) => typeof key === "string").slice(0, MOST) : [];
  } catch {
    return [];
  }
}

export function rememberOpened(key: string) {
  const keys = [key, ...openedBefore().filter((other) => other !== key)].slice(0, MOST);
  try { localStorage.setItem(place(), JSON.stringify(keys)); } catch { /* the next time the list is shorter */ }
}

const Thing = opened.input.shape.things.element;

/** The ones that the server has to read. The pages and the saved filters are not among them. */
export function thingsOf(keys: readonly string[]): InputOf<typeof opened>["things"] {
  return keys.flatMap((key) => {
    const [kind, id] = key.split(":");
    const thing = Thing.safeParse({ kind, [kind === "card" ? "printingId" : `${kind}Id`]: id });
    return thing.success ? [thing.data] : [];
  });
}
