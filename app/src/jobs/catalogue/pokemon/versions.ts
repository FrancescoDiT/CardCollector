// Which versions a card has, from its answer and from what is saved. Without database.
import type { LinkSource } from "../../prices/links.ts";
import type { SourceCard } from "./tcgdex.ts";

/** What tells two versions of a card apart. The database accepts one row for each. */
export type Key = { finish: string; edition: string; detail: string; size: string };
export const keyOf = ({ finish, edition, detail, size }: Key) => [finish, edition, detail, size].join("\t");
export const wordsOf = (key: Key) => [key.finish, key.edition, key.detail, key.size].filter((word) => word !== "" && word !== "none" && word !== "standard").join(" ");

/** `products`: every id that the source gives to this version, the lowest first. */
export type Version = Key & { sourceId: string; unconfirmed: boolean; products: Record<LinkSource, string[]> };
export type SavedVersion = Key & { variantId: string; printingId: string; isManual: boolean; sourceId: string | null; unconfirmed: boolean; products: Record<LinkSource, string[]> };

/** What the source writes as `variantId` when it has no list of the versions and makes one up: always one `normal`, also for a card that exists only as holo. */
const INVENTED = "generated";

const FINISHES = ["normal", "holo", "reverse", "lenticular", "metal"];
const SIZES = ["standard", "jumbo"];
/** The names of the finishes in the prices of TCGplayer, and what else is beside them. */
const PRICED: Readonly<Record<string, string>> = { normal: "normal", holofoil: "holo", "reverse-holofoil": "reverse" };
const NOT_FINISHES = ["unit", "updated"];

/** A stamp can be written in more than one way, and the version would be there twice. */
const plain = (text: string) => text.trim().toLowerCase().replace(/[\s_]+/g, "-");

type Element = NonNullable<SourceCard["variants_detailed"]>[number];

function partsOf({ type, subtype, stamp, foil, size }: Element) {
  const stamps = [...new Set((stamp ?? []).map(plain))].sort();
  const run = plain(subtype ?? "");
  const pattern = plain(foil ?? "");
  const isFirst = stamps.includes("1st-edition");
  const detail = [run === "unlimited" ? "" : run, stamps.filter((one) => one !== "1st-edition").join("+"), pattern].filter((part) => part !== "").join("|");
  return {
    key: { finish: type, edition: isFirst ? "first" : run === "unlimited" ? "unlimited" : "none", detail, size: size ?? "standard" },
    /** With another stamp or with a pattern a version is nearly always another product, so the one of the card is not for it. */
    hasProductOfCard: pattern === "" && (stamps.length === 0 || (stamps.length === 1 && ["1st-edition", "set-logo"].includes(stamps[0]!))),
  };
}

const LINK_SOURCES = ["cardmarket", "tcgplayer"] as const satisfies LinkSource[];
const productsFrom = (ids: (source: LinkSource) => (number | null | undefined)[]) =>
  Object.fromEntries(LINK_SOURCES.map((source) => [source, [...new Set(ids(source).filter((id) => typeof id === "number"))].sort((a, b) => a - b).map(String)])) as Record<LinkSource, string[]>;

export type Listed = {
  /** `real`: the list of the source. `priced`: that list is invented, and these are the finishes with a price. `unknown`: nothing says which ones exist. */
  from: "real" | "priced" | "unknown";
  versions: Version[];
  /** More elements of the list are one version. */
  isRepeated: boolean;
  /** Versions with a finish or a size that we do not have. */
  leftOut: string[];
  /** Names among the prices of TCGplayer that nobody has seen before. */
  unknownPrices: string[];
  /** Spellings that were corrected. */
  spellings: Record<string, string>;
  /** Versions left without a link to Cardmarket, although the card has one. */
  otherProducts: number;
};

/** The versions that the answer lists. */
export function listedIn(card: SourceCard): Listed {
  const elements = card.variants_detailed ?? [];
  const isInvented = elements.some(({ variantId }) => variantId === INVENTED);
  const known = isInvented ? [] : elements.filter(({ type, size }) => FINISHES.includes(type) && SIZES.includes(size ?? "standard"));
  const leftOut = isInvented ? [] : elements.filter((element) => !known.includes(element)).map(({ type, size }) => `${type} ${size ?? ""}`.trim());
  if (known.length === 0) return pricedIn(card, leftOut);

  const groups = [...Map.groupBy(known, (element) => keyOf(partsOf(element).key)).values()];
  let otherProducts = 0;
  const versions = groups.map((group): Version => {
    const { key, hasProductOfCard } = partsOf(group[0]!);
    const products = productsFrom((source) => {
      const own = group.map(({ thirdParty }) => thirdParty?.[source]).filter((id) => typeof id === "number");
      return own.length > 0 || !hasProductOfCard ? own : [card.thirdParty?.[source]];
    });
    if (products.cardmarket.length === 0 && card.thirdParty?.cardmarket) otherProducts++;
    return { ...key, sourceId: group.map(({ variantId }) => variantId ?? "").sort()[0]!, unconfirmed: false, products };
  });
  const written = known.flatMap(({ subtype, stamp, foil }) => [subtype, ...(stamp ?? []), foil]).filter((text) => typeof text === "string");
  return {
    from: "real",
    versions,
    isRepeated: groups.length < known.length,
    leftOut,
    unknownPrices: [],
    spellings: Object.fromEntries(written.filter((text) => plain(text) !== text).map((text) => [text, plain(text)])),
    otherProducts,
  };
}

function pricedIn(card: SourceCard, leftOut: string[]): Listed {
  const names = Object.keys(card.pricing?.tcgplayer ?? {}).filter((name) => !NOT_FINISHES.includes(name));
  const finishes = names.flatMap((name) => PRICED[name] ?? []);
  return {
    from: finishes.length > 0 ? "priced" : "unknown",
    versions: finishes.map((finish) => invented(card, finish)),
    isRepeated: false,
    leftOut,
    unknownPrices: names.filter((name) => !(name in PRICED)),
    spellings: {},
    otherProducts: 0,
  };
}

const invented = (card: SourceCard, finish: string, unconfirmed = false): Version => ({
  finish, edition: "none", detail: "", size: "standard", sourceId: INVENTED, unconfirmed, products: productsFrom((source) => [card.thirdParty?.[source]]),
});

/**
 * What to write for a card. Every card needs a version, or nobody could register it, so one about which nothing is known gets a `normal` to confirm.
 * A bad answer adds nothing to a card that has already something better.
 * `gone` are the saved versions that somebody made up and that the answer does not confirm. The others stay, also when the answer does not list them any more.
 */
export function toWrite(card: SourceCard, listed: Listed, saved: SavedVersion[]): { versions: Version[]; gone: SavedVersion[] } {
  if (listed.from === "unknown") {
    if (saved.length === 0) return { versions: [invented(card, "normal", true)], gone: [] };
    // The same ones again, because their product can have arrived.
    return { versions: saved.filter(({ sourceId }) => sourceId === INVENTED).map(({ finish, unconfirmed }) => invented(card, finish, unconfirmed)), gone: [] };
  }
  if (listed.from === "priced" && saved.some(({ isManual, sourceId }) => !isManual && sourceId !== INVENTED)) return { versions: [], gone: [] };
  const keys = new Set(listed.versions.map(keyOf));
  const isInvented = ({ isManual, sourceId, unconfirmed }: SavedVersion) => !isManual && (unconfirmed || (listed.from === "real" && sourceId === INVENTED));
  return { versions: listed.versions, gone: saved.filter((version) => isInvented(version) && !keys.has(keyOf(version))) };
}
