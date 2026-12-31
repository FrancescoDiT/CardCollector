// How the names, the codes and the numbers of Yu-Gi-Oh! are read, for all its sources.
/** The key of a set, from its name: two sets can have the same code. */
export const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The source loses the zeros in front of the number that is printed on the card. */
export const padded = (id: number) => String(id).padStart(8, "0");

const ENTITIES: Record<string, string> = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " " };
/** YGOPRODeck writes some names for a web page: `Legendary 5D&apos;s Decks`. */
export const plainText = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (whole, decimal?: string, hex?: string, name?: string) =>
    name ? (ENTITIES[name.toLowerCase()] ?? whole) : String.fromCodePoint(decimal ? Number(decimal) : Number.parseInt(hex!, 16)));

/** What the source writes in the place of a rarity, mostly for the sets that are not out yet. */
const NOT_A_RARITY = /^(\d*|new|new artwork|reprint|cr|force-smw|.*debut)$/i;
export const UNKNOWN = "unknown";
export function rarityOf(text: string | null | undefined): string {
  const rarity = (text ?? "").trim();
  if (NOT_A_RARITY.test(rarity)) return UNKNOWN;
  return rarity === "PLatinum Secret Rare" ? "Platinum Secret Rare" : rarity;
}
