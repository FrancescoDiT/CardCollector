// Custom sets. Server: WU-48. Screens: WU-37.
// A list of cards that the person makes, also of more games. A place is one exact printing, with its set, number and rarity.
// Any finish, edition, language and condition fills it. A collection completes a custom set like an expansion.

import { z } from "zod";
import { CustomSetBrief, PrintingBrief } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { reading, writing } from "./core.ts";
import { cardsDoNotFit, leaving, nameTaken, notFound } from "./errors.ts";
import { ChecklistRow } from "./sets.ts";
import {
  Amount, CollectionId, Count, CustomSetId, GameScope, LocalName, Moment, Name, PageNumber, pageOf, paragraph, PrintingId, SearchText, Total,
} from "./values.ts";

/** The most cards of a set. It keeps a request small, and it is more than 200 pages of a binder. */
export const MAX_CARDS = 2000;

/** The cards of a set in their order, each one once. The whole list is always sent, because it takes the place of the one before. */
export const CardList = z
  .array(PrintingId)
  .min(1)
  .max(MAX_CARDS)
  .refine((cards) => new Set(cards).size === cards.length);

// ---------- readings ----------

/** The custom sets of the person in the order they were made, with three pictures and the owned cards out of all. For the panel in the page of the sets, so it follows the filters of that page. */
export const list = reading({
  name: "customSets.list",
  live: true,
  input: z.strictObject({
    /** Only the sets with a card of this game. Their numbers count every game. */
    game: GameScope,
    /** Looks at name and description. */
    search: SearchText.default(""),
    /** Only the sets with an owned card. */
    ownedOnly: z.boolean().default(false),
  }),
  output: z.strictObject({
    customSets: z.array(
      CustomSetBrief.extend({
        cards: Count,
        /** Places with a copy of the person, wherever it is. */
        owned: Count,
        /** The first three cards of the list. */
        top: z.array(PrintingBrief).max(3),
      }),
    ),
    /** All of them, without the filters. */
    all: Count,
  }),
});

/** The page of a custom set without its cards: totals, what the missing ones would cost, and the collections that complete it. It always counts every game. */
export const one = reading({
  name: "customSets.one",
  input: z.strictObject({ customSetId: CustomSetId }),
  output: CustomSetBrief.extend({
    description: z.string(),
    createdAt: Moment,
    cards: Count,
    owned: Count,
    /** Every owned copy of its cards. */
    value: Total,
    /** One copy of each missing card, in its cheapest version. */
    cost: Total,
    /** In the order they were made. `have` counts only the copies inside, so it can be less than `owned`. */
    collections: z.array(CollectionBrief.extend({ have: Count })),
  }),
  errors: { notFound },
});

/** The cards of a custom set in its order: all of them, the owned ones or the missing ones. The rows are those of the page of an expansion, because one list draws both. */
export const checklist = reading({
  name: "customSets.checklist",
  live: true,
  input: z.strictObject({ customSetId: CustomSetId, show: z.enum(["all", "owned", "missing"]).default("all"), page: PageNumber }),
  output: pageOf(ChecklistRow).extend({
    /** For the buttons, whatever is shown. `toWish` are the missing cards without a wish: with none of them the button that adds them all is off. */
    counts: z.strictObject({ all: Count, owned: Count, missing: Count, toWish: Count }),
  }),
  errors: { notFound },
});

/** The missing cards of a custom set, all together, for the text to copy and send to somebody. */
export const missing = reading({
  name: "customSets.missing",
  live: true,
  input: z.strictObject({ customSetId: CustomSetId }),
  output: z.strictObject({
    cards: z
      .array(z.strictObject({ code: z.string(), name: LocalName, setName: LocalName, rarity: z.string().nullable(), lowest: Amount.nullable() }))
      .max(MAX_CARDS),
  }),
  errors: { notFound },
});

/**
 * What the window of a set opens with: an empty one, the cards that a collection has now, in the order of its page, or a set to change.
 * The window then works on its own list until it is saved.
 */
export const draft = reading({
  name: "customSets.draft",
  live: true,
  input: z.strictObject({
    from: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("nothing") }),
      z.strictObject({ kind: z.literal("collection"), collectionId: CollectionId }),
      z.strictObject({ kind: z.literal("customSet"), customSetId: CustomSetId }),
    ]),
  }),
  output: z.strictObject({
    name: z.string(),
    description: z.string(),
    /** With the lowest price, so the window can sort them by name, by expansion and by price without asking again. */
    cards: z.array(PrintingBrief.extend({ lowest: Amount.nullable() })).max(MAX_CARDS),
    /** Cards of a very large collection for which there was no more room, so the window can say it. Otherwise zero. */
    leftOut: Count,
    /** Names of the other custom sets, to say that one is taken while it is typed. */
    otherNames: z.array(z.string()),
  }),
  errors: { notFound },
});

// ---------- writings ----------

/** Makes a custom set with its cards. */
export const create = writing({
  name: "customSets.create",
  undo: true,
  input: z.strictObject({ name: Name, description: paragraph(160), cards: CardList }),
  output: z.strictObject({ customSetId: CustomSetId }),
  errors: { nameTaken, notFound },
});

/**
 * Saves name, description and list together, as the window has them. The collections that complete the set follow the new list.
 * When a card that leaves the list has copies in one of them, the person is asked first. On a yes those copies become free.
 */
export const update = writing({
  name: "customSets.update",
  undo: true,
  input: z.strictObject({ customSetId: CustomSetId, name: Name, description: paragraph(160), cards: CardList, leaving }),
  output: z.strictObject({
    /** Copies that went back to the free ones. */
    copies: Count,
    /** Collections that follow the new list. Zero when only the name or the description changed. */
    collections: Count,
  }),
  errors: { notFound, nameTaken, cardsDoNotFit },
});

/**
 * Puts on the wishlist every missing card of a custom set that is not there yet, in the order of the list.
 * When exactly one collection completes the set, the wishes are for it.
 */
export const wishMissing = writing({
  name: "customSets.wishMissing",
  undo: true,
  input: z.strictObject({ customSetId: CustomSetId }),
  /** Zero when every missing card was already on the wishlist. Then nothing changed, and there is nothing to undo. */
  output: z.strictObject({ added: Count }),
  errors: { notFound },
});

/** Removes a custom set. The collections that complete it keep their cards, in the order of the set, and take any card. The undo links them again. */
export const remove = writing({
  name: "customSets.remove",
  undo: true,
  redraws: false, // the page behind is the one of this set, so the screen goes to the page of the sets
  input: z.strictObject({ customSetId: CustomSetId }),
  output: z.strictObject({
    /** Collections that completed it, by name. */
    collections: z.array(z.string()),
  }),
  errors: { notFound },
});
