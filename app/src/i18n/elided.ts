import type { Language } from "./texts.ts";

const ELIDED: Readonly<Record<string, string>> = { il: "l'", dal: "dall'", al: "all'", del: "dell'" };

/** Italian says "l'8 dicembre" and "dall'11 marzo", not "il 8" and "dal 11". The same for "dell'8%". */
export const elide = (text: string) =>
  text.replace(/\b(il|dal|al|del) (?=(?:8|11) |(?:1|11|8\d*)(?:[.,]\d+)?%)/gi, (_, word: string) => {
    const next = ELIDED[word.toLowerCase()]!;
    return word[0] === word[0]!.toUpperCase() ? next[0]!.toUpperCase() + next.slice(1) : next;
  });

/** `Intl` writes "3254" in Italian, while every number of the app is "3.254". A value that is a number is a quantity: a code and a day come as text. */
const dotted = (text: string, values: unknown) =>
  text.replace(/\b\d{4}\b/g, (found) => (Object.values(values ?? {}).includes(Number(found)) ? `${found[0]}.${found.slice(1)}` : found));

type Call = (...input: unknown[]) => string;
type Translator = Call & { rich: (...input: unknown[]) => unknown; markup: Call; raw: unknown; has: unknown };

/** A translator whose Italian sentences have the right article before a number, and its dot inside. Nothing else changes, so its type does not either. */
export function elided<T>(t: T, language: Language): T {
  if (language !== "it") return t;
  const plain = t as Translator;
  const { rich, markup, raw, has } = plain;
  const written = (text: string, [, values]: unknown[]) => dotted(elide(text), values);
  const inside = (node: unknown, input: unknown[]): unknown => (typeof node === "string" ? written(node, input) : Array.isArray(node) ? node.map((one) => inside(one, input)) : node);
  const right: Translator = Object.assign((...input: unknown[]) => written(plain(...input), input), {
    rich: (...input: unknown[]) => inside(rich(...input), input),
    markup: (...input: unknown[]) => written(markup(...input), input),
    raw,
    has,
  });
  return right as T;
}
