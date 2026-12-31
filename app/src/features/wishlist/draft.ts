// What is in the form of a wish, and what of it goes to the server.
import type { z } from "zod";
import type { PricedVersion, Version } from "@/contracts/cards-in-common.ts";
import type { InputOf } from "@/contracts/core.ts";
import type { ArrivalKind, CardLanguage, Condition, Currency } from "@/contracts/values.ts";
import type { change } from "@/contracts/wishes.ts";
import type { Language } from "@/i18n/texts.ts";
import { moneyFrom, typedFrom, type Typed } from "@/lib/typed-money.ts";
import { sameMoney } from "./limits.ts";
import type { Wish } from "./wish-name.ts";

type Kind = z.output<typeof ArrivalKind>;
/** The version that was chosen. Its details find the same one in another card. A card with one version only does not say them. */
type Chosen = Pick<z.output<typeof Version>, "variantId"> & Partial<z.output<typeof Version>>;

export type Draft = {
  copies: number;
  version: Chosen | null;
  lang: z.output<typeof CardLanguage> | null;
  condition: z.output<typeof Condition> | null;
  limit: Typed;
  kind: Kind | null;
  paid: Typed;
  collectionId: string | null;
  note: string;
};

/** The form of a wish, or an empty one. */
export const draftOf = (wish: Wish | null, currency: z.output<typeof Currency>, language: Language): Draft => ({
  copies: 1,
  version: wish?.variantId ? { ...wish.shown.version, variantId: wish.variantId } : null,
  lang: wish?.lang ?? null,
  condition: wish?.condition ?? null,
  limit: typedFrom(wish?.limit?.typed ?? null, currency, language),
  kind: wish?.kind ?? null,
  paid: typedFrom(wish?.paid?.typed ?? null, currency, language),
  collectionId: wish?.collection?.collectionId ?? null,
  note: wish?.note ?? "",
});

/** Only a purchase has a price, and what is not known yet can be one. */
export const hasPrice = (kind: Kind | null) => kind === null || kind === "purchase";

/** The chosen version among those of the card on the screen, after a change of card the one with the same details. Null is any version. */
export const versionIn = (versions: readonly z.output<typeof PricedVersion>[], chosen: Chosen | null) =>
  versions.find(({ variantId }) => variantId === chosen?.variantId) ??
  versions.find((one) => chosen !== null && one.finish === chosen.finish && one.edition === chosen.edition && one.detail === chosen.detail && one.size === chosen.size) ??
  null;

type Details = Required<Omit<InputOf<typeof change>, "wishId" | "printingId">>;

export const detailsFrom = ({ lang, condition, limit, kind, paid, note }: Draft, variantId: string | null, collectionId: string | null): Details => ({
  variantId, lang, condition, kind, collectionId,
  limit: moneyFrom(limit),
  paid: hasPrice(kind) ? moneyFrom(paid) : null,
  note: note.trim() || null,
});

/**
 * Only what is different from the wish that was opened. An amount that nobody touched is not sent: with the same limit written again its notice would go away,
 * and what another window has changed meanwhile stays.
 */
export function changesTo(wish: Wish, printingId: string, now: Details): Omit<InputOf<typeof change>, "wishId"> {
  const before: Details = {
    variantId: wish.variantId, lang: wish.lang, condition: wish.condition, kind: wish.kind, note: wish.note,
    collectionId: wish.collection?.collectionId ?? null,
    limit: wish.limit?.typed ?? null,
    paid: wish.paid?.typed ?? null,
  };
  const same = (name: keyof Details) => (name === "limit" || name === "paid" ? sameMoney(now[name] as never, before[name] as never) : now[name] === before[name]);
  const changed = Object.fromEntries((Object.keys(now) as (keyof Details)[]).filter((name) => !same(name)).map((name) => [name, now[name]]));
  return printingId === wish.printing.printingId ? changed : { printingId, ...changed };
}
