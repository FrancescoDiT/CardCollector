// Collections and pages of the binder. Server: WU-47. Screens: WU-26, WU-27, WU-30, WU-33.
// A copy is free or in one collection. The free ones are the pool, and a collection takes its copies only from there.
// A collection can have a set to complete. Then it takes only the cards of that set, and shows the places of the missing ones.

import { z } from "zod";
import { CustomSetBrief, PrintingBrief, Progress, RarityTells, SetBrief, Tells, Version } from "./cards-in-common.ts";
import { reading, writing } from "./core.ts";
import { cardNotAccepted, cardsDoNotFit, changedMeanwhile, leaving, nameTaken, notEnoughFree, notFound } from "./errors.ts";
import { PlaceBrief } from "./places.ts";
import {
  Amount, CardLanguage, CollectionId, Condition, Count, CustomSetId, Game, GameScope, HoldingId, LocalName, MAX_SELECTED, Moment, Name, PAGE_SIZE, PageNumber,
  pageOf, paragraph, PlaceId, PrintingId, Quantity, SearchText, SetId, Total, VariantId,
} from "./values.ts";

// ---------- what a collection is and what it takes ----------

/** The colour of a cover, as an angle on the wheel of the colours. The window offers ten of them. The database can have none, and then the server gives 10. */
export const Hue = z.int().min(0).max(360);

/** A collection in few words. Every list that names one uses it. */
export const CollectionBrief = z.strictObject({ collectionId: CollectionId, name: z.string(), hue: Hue });

/** A set to complete: an expansion, or a custom set of the person. */
export const SetChoice = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("set"), setId: SetId }),
  z.strictObject({ kind: z.literal("customSet"), customSetId: CustomSetId }),
]);

/** What a new collection takes. The limit to one game is chosen here and never later. A set decides the games by itself. */
export const LimitChoice = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("all") }),
  z.strictObject({ kind: z.literal("game"), game: Game }),
  ...SetChoice.options,
]);

/** What a collection takes, with what the screen writes about it. */
export const Takes = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("all") }),
  z.strictObject({ kind: z.literal("game"), game: Game }),
  z.strictObject({ kind: z.literal("set"), set: SetBrief }),
  z.strictObject({ kind: z.literal("customSet"), customSet: CustomSetBrief }),
]);

/** A collection with what it takes, for every list where one can be chosen. */
export const CollectionToChoose = CollectionBrief.extend({ takes: Takes });

export const Cover = CollectionToChoose.extend({
  copies: Count,
  value: Total,
  /** The most precious cards, each picture once, the first one on top. */
  top: z.array(PrintingBrief).max(3),
  /** Null without a set to complete. */
  progress: Progress.nullable(),
});

// ---------- pockets and rows ----------

/** By hand is the order of the pockets. The other ones only change what is on the screen. With a custom set, "number" is the order of its list. */
export const BinderOrder = z.enum(["hand", "value", "name", "number", "recent"]);

/** A pocket of nine on a page: 1 to 3 is the first row. */
export const PocketAt = z.strictObject({ page: z.int().min(1).max(9999), pocket: z.int().min(1).max(9) });

/** The place of a card that the set still needs. */
export const MissingPlace = z.strictObject({
  kind: z.literal("missing"),
  /** The card of the place. When more printings fill it, the one with the lowest number. */
  printing: PrintingBrief,
  rarityTells: RarityTells,
  /** A free copy that can fill it at once: the best kept one. */
  free: HoldingId.nullable(),
  /** When none is free, the name of another collection that has one. */
  elsewhere: z.string().nullable(),
});

/** One of the nine pockets of a page. */
export const Pocket = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("empty") }),
  /** A card, or a place, of a game that is not the chosen one. */
  z.strictObject({ kind: z.literal("hidden"), game: Game }),
  /** All the copies of one version, in every language and condition. */
  z.strictObject({
    kind: z.literal("card"),
    version: Version,
    printing: PrintingBrief,
    /** Language of the kind with the most copies. The picture is in this language when it exists. */
    lang: CardLanguage,
    copies: z.int().min(1),
    /** One copy of the kind with the most copies. */
    price: Amount.nullable(),
    /** There when all the copies are of one language and condition. A single copy leaves with it at once, without the small window. */
    holdingId: HoldingId.nullable(),
    tells: Tells,
  }),
  MissingPlace,
]);

/** A row of the table: the copies of one language and condition, or the place of a missing card. */
export const Row = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("copies"),
    holdingId: HoldingId,
    version: Version,
    printing: PrintingBrief,
    lang: CardLanguage,
    condition: Condition,
    rarityTells: RarityTells,
    copies: z.int().min(1),
    /** Copies that could still go in, so the counter knows where to stop. */
    free: Count,
    price: Amount.nullable(),
    /** Price of all the copies of the row. */
    value: Amount.nullable(),
  }),
  /** The lowest price is the one of any printing, finish and edition that fills the place. */
  MissingPlace.extend({ lowest: Amount.nullable() }),
]);

/** What is on the screen of a collection. The binder and the table read the same view. */
const view = {
  collectionId: CollectionId,
  game: GameScope,
  /** Null is the usual one: by hand, or "number" when the collection completes a custom set. */
  order: BinderOrder.nullable().default(null),
  /** The places of the missing cards. They follow the numbers, so `order` does not count while they are shown. Without a set it changes nothing. */
  missing: z.boolean().default(true),
  /** Names, numbers and printed codes. Also the names and the code of the expansion, but not with an expansion to complete: they would find every card. */
  search: SearchText.default(""),
  /** Opens where the first of these copies is, for example after they have come in. */
  find: z.array(HoldingId).max(MAX_SELECTED).default([]),
};
/** The view after the choices of the server. */
const shown = { order: BinderOrder, missing: z.boolean() };

// ---------- readings ----------

/**
 * The collections that can hold the cards of the chosen game, each with its cover: copies, value, three cards and progress. They are in the order they were made.
 * With a game chosen, a cover shows and counts only the cards and the places of that game.
 */
export const list = reading({
  name: "collections.list",
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({
    collections: z.array(Cover),
    /** All the collections of the person, whatever the game. */
    all: Count,
  }),
});

/** How many copies are in collections and how many are free, for each game, and the value of those in collections. With the list above it draws the diagram too. */
export const pool = reading({
  name: "collections.pool",
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({
    /** Always the three games. The free copies are the difference. */
    games: z.array(z.strictObject({ game: Game, owned: Count, assigned: Count })).length(3),
    /** Copies in collections, of the chosen game. */
    inside: Total,
  }),
});

/** Every collection with its colour and what it takes, by name. For the window that makes one, which checks the name while it is typed, and for the lists where one can be chosen. */
export const names = reading({
  name: "collections.names",
  live: true,
  input: z.strictObject({}),
  output: z.strictObject({ collections: z.array(CollectionToChoose) }),
});

/** The page of one collection without its cards: what it takes, where it is, its totals, and how far its set is. */
export const one = reading({
  name: "collections.one",
  input: z.strictObject({ collectionId: CollectionId, game: GameScope }),
  output: CollectionToChoose.extend({
    description: z.string(),
    createdAt: Moment,
    place: PlaceBrief.nullable(),
    /** False when it cannot hold a card of the chosen game. Then everything below is zero, except `games` and `whole`, which always count every game. */
    fits: z.boolean(),
    copies: Count,
    /** Different printings: two finishes of one card count once, two rarities or two expansions are two. */
    cards: Count,
    value: Total,
    /** The free copies that it takes, of the chosen game. */
    free: Count,
    /** Copies by game, whatever the chosen one. Always the three games. */
    games: z.array(z.strictObject({ game: Game, copies: Count })).length(3),
    goal: z
      .strictObject({
        progress: Progress,
        /** The same with the cards of every game. It is different only for a custom set with more games. */
        whole: Progress,
        /** Missing cards with a free copy, that one button can put in. */
        fillable: Count,
        /** Missing cards whose copies are all in other collections. */
        elsewhere: Count,
      })
      .nullable(),
  }),
  errors: { notFound },
});

/** Some pages of a binder, nine pockets each, with the places of the missing cards, the empty pockets and the grey ones of the other games. */
export const binder = reading({
  name: "collections.binder",
  live: true,
  input: z.strictObject({
    ...view,
    /** First page wanted. With `find` it is the page before the one that has the card. */
    from: PageNumber,
    pages: z.int().min(1).max(8).default(4),
    /** What the screen is showing now, so a card that leaves does not move the others. It counts only by hand. Null when the view is opened. */
    grey: z.boolean().nullable().default(null),
  }),
  output: z.strictObject({
    ...shown,
    /** Pages of the binder, at least 1. There is one more, empty, when the last one is full and the cards can be moved. */
    pages: z.int().min(1),
    sheets: z.array(z.strictObject({ page: z.int().min(1), pockets: z.array(Pocket).length(9) })).max(8),
    /** Cards and places on all the pages, without the empty and the grey pockets. Zero with a search means that nothing was found. */
    total: Count,
    /** Where the first of the copies in `find` is. Null when the search or the game hides them all. */
    found: PocketAt.nullable(),
    /** The order is the one by hand, and neither the search nor the chosen game hides a card. */
    movable: z.boolean(),
    /** "Back to the order of arrival" would change something: the cards are in another order, or a card that left has an empty pocket before other cards. */
    arranged: z.boolean(),
    /** With one game chosen, the cards or the places of the other games are grey pockets. False when they are left out. */
    grey: z.boolean(),
  }),
  errors: { notFound },
});

/** The table of a collection, one row for each language and condition of a card, with the places of the missing cards. */
export const copies = reading({
  name: "collections.copies",
  live: true,
  input: z.strictObject({ ...view, page: PageNumber }),
  output: pageOf(Row).extend({
    ...shown,
    /** Which row of this page has the first of the copies in `find`, from 0. The page is the one of that row, whatever `page` says. */
    found: z.int().min(0).max(PAGE_SIZE - 1).nullable(),
  }),
  errors: { notFound },
});

/** The copies of one version by language and condition: how many are in the collection, and how many are free. For the small window of a pocket. */
export const kinds = reading({
  name: "collections.kinds",
  live: true,
  input: z.strictObject({ collectionId: CollectionId, variantId: VariantId }),
  output: z.strictObject({
    rarityTells: RarityTells,
    /** Only the kinds with a copy inside or free, the best condition first. */
    kinds: z.array(z.strictObject({ holdingId: HoldingId, lang: CardLanguage, condition: Condition, copies: Count, free: Count })).max(500),
  }),
  errors: { notFound },
});

/**
 * The free copies that a collection takes, with a search. For the panel that adds cards to it.
 * What the chosen copies are worth is added up in the browser, in whole cents, from the prices of these rows.
 */
export const offer = reading({
  name: "collections.offer",
  live: true,
  input: z.strictObject({
    collectionId: CollectionId,
    game: GameScope,
    search: SearchText.default(""),
    /** Null is the usual one: "number" with a set to complete, otherwise "value". */
    order: BinderOrder.exclude(["hand"]).nullable().default(null),
    page: PageNumber,
  }),
  output: pageOf(
    z.strictObject({
      holdingId: HoldingId,
      version: Version,
      printing: PrintingBrief,
      lang: CardLanguage,
      condition: Condition,
      rarityTells: RarityTells,
      price: Amount.nullable(),
      free: z.int().min(1),
      /** Where the free copies are in the house. */
      place: z.string().nullable(),
      note: z.string().nullable(),
    }),
  ).extend({
    order: BinderOrder.exclude(["hand"]),
    /** Free copies that it takes, without the search. Zero says that there is nothing to add. */
    free: Count,
    /** The person owns a card that it takes, free or not. */
    owned: z.boolean(),
  }),
  errors: { notFound },
});

/** The cover as it would be with another set to complete, while the person chooses in the window: the copies that would stay, three cards, and how many copies would leave. */
export const preview = reading({
  name: "collections.preview",
  live: true,
  input: z.strictObject({ collectionId: CollectionId, completes: SetChoice.nullable() }),
  output: z.strictObject({ copies: Count, leaving: Count, top: z.array(PrintingBrief).max(3) }),
  errors: { notFound },
});

/** The collections that take a card, by name. For the form of a wish. The form that adds copies and the page of a card have them in their own readings. */
export const takingCard = reading({
  name: "collections.takingCard",
  live: true,
  input: z.strictObject({ printingId: PrintingId }),
  output: z.strictObject({
    collections: z.array(CollectionToChoose),
    /** All the collections of the person, to tell "none takes this card" from "there are none". */
    all: Count,
  }),
  errors: { notFound },
});

/** The collections that take at least one of some chosen cards, with how many copies would go in. For the window of a selection, where the cards of a collection can be of many games and sets. */
export const takingCopies = reading({
  name: "collections.takingCopies",
  live: true,
  input: z.strictObject({ holdingIds: z.array(HoldingId).min(1).max(MAX_SELECTED) }),
  output: z.strictObject({
    collections: z.array(
      CollectionToChoose.extend({
        /** Chosen cards that it takes, free or not. The others would stay out. */
        takesCards: z.int().min(1),
        /** Copies that would go in with one of each card. Zero when no copy is free. */
        oneOfEach: Count,
        /** Copies that would go in with every free one. */
        everyFree: Count,
      }),
    ),
  }),
  errors: { notFound },
});

/** The sets that a collection can complete, found by both names and by code: first the custom sets of the person, then the released expansions of each game, the newest first. */
export const setsToComplete = reading({
  name: "collections.setsToComplete",
  live: true,
  input: z.strictObject({
    /** The game that the collection is limited to. It leaves out the other expansions, and never a custom set. */
    game: GameScope,
    search: SearchText.default(""),
    page: PageNumber,
  }),
  output: z.strictObject({
    /** All of them, on the first page only. */
    customSets: z.array(CustomSetBrief.extend({ cards: Count })),
    /** One list for each game that has some, each with its own pages. */
    expansions: z.array(z.strictObject({ game: Game, sets: pageOf(SetBrief.extend({ places: Count })) })).max(3),
  }),
});

// ---------- writings: the collection ----------

/** Makes a collection, with the set to complete when there is one. It starts empty. */
export const create = writing({
  name: "collections.create",
  undo: true,
  input: z.strictObject({ name: Name, description: paragraph(160), hue: Hue, takes: LimitChoice }),
  output: z.strictObject({ collectionId: CollectionId }),
  errors: { nameTaken, notFound },
});

/**
 * Changes what is sent, and leaves the rest as it is. A new set to complete can make some copies go back to the free ones: then the person is asked first.
 * Without a set the limit to one game stays, and a collection that completed a custom set takes every card.
 */
export const update = writing({
  name: "collections.update",
  undo: true,
  input: z.strictObject({
    collectionId: CollectionId,
    name: Name.optional(),
    description: paragraph(160).optional(),
    hue: Hue.optional(),
    /** Where the binder is in the house. Null takes the place away. */
    placeId: PlaceId.nullable().optional(),
    completes: SetChoice.nullable().optional(),
    leaving,
  }),
  /** Copies that went back to the free ones. */
  output: z.strictObject({ copies: Count }),
  errors: { notFound, nameTaken, cardsDoNotFit },
});

/** Removes a collection. Its copies become free, and none is lost. It cannot be undone, so the screen asks first. */
export const remove = writing({
  name: "collections.remove",
  redraws: false, // the page behind is the one of this collection, so the screen goes to the list
  input: z.strictObject({ collectionId: CollectionId }),
  output: z.strictObject({ copies: Count }),
  errors: { notFound },
});

// ---------- writings: the copies ----------

/**
 * Puts free copies in a collection. A new card gets the first pocket after the last one.
 * What cannot go in stays out: the cards that the collection does not take, and the copies that are not free any more.
 * So a whole selection can be sent. The answer says how many copies went in, and it is a refusal only when there are none.
 */
export const putIn = writing({
  name: "collections.putIn",
  undo: true,
  input: z.strictObject({
    collectionId: CollectionId,
    cards: z
      .array(z.strictObject({ holdingId: HoldingId, quantity: Quantity }))
      .min(1)
      .max(MAX_SELECTED)
      .refine((cards) => new Set(cards.map((card) => card.holdingId)).size === cards.length),
    /**
     * One more copy with the plus of a counter. When an earlier removal is undone, these copies count as already back:
     * who takes out one copy by mistake and puts it in again with the plus has one after the undo, and not two.
     */
    counter: z.boolean().default(false),
  }),
  output: z.strictObject({
    copies: z.int().min(1),
    /** What to look for in the binder: the cards with a new pocket, or all of them when none is new. It goes in `find`. */
    show: z.array(HoldingId).min(1).max(MAX_SELECTED),
  }),
  errors: { notFound, notEnoughFree, cardNotAccepted },
});

/**
 * Takes copies out of a collection. They become free. When the last copy of a card leaves, its pocket stays empty and no other card moves.
 * When fewer copies are inside than the ones asked, those leave. A card that is not of the person is `notFound`. Otherwise it is a refusal only when none of the cards is inside any more.
 */
export const takeOut = writing({
  name: "collections.takeOut",
  undo: true,
  input: z.strictObject({
    collectionId: CollectionId,
    cards: z
      .array(
        z.strictObject({
          holdingId: HoldingId,
          /** How many leave. Null is all of them, whatever their number is by now. */
          quantity: Quantity.nullable(),
        }),
      )
      .min(1)
      .max(MAX_SELECTED)
      .refine((cards) => new Set(cards.map((card) => card.holdingId)).size === cards.length),
  }),
  output: z.strictObject({ copies: z.int().min(1) }),
  errors: { notFound, changedMeanwhile },
});

/** Puts a free copy in every place of the set that is empty and can be filled, the best kept one for each. When there is none any more, the answer is `changedMeanwhile`. */
export const fill = writing({
  name: "collections.fill",
  undo: true,
  input: z.strictObject({
    collectionId: CollectionId,
    /** Only the places of this game, as on the screen. */
    game: GameScope,
  }),
  output: z.strictObject({
    copies: z.int().min(1),
    /** The name of the card, when it is only one. */
    name: LocalName.nullable(),
  }),
  errors: { notFound, changedMeanwhile },
});

// ---------- writings: the pockets ----------

/** Moves a card to another pocket. When the pocket has a card, the two swap. The screen draws the move by itself, and asks the binder again after the last one. */
export const moveCard = writing({
  name: "collections.moveCard",
  undo: true,
  redraws: false,
  input: z.strictObject({
    collectionId: CollectionId,
    card: VariantId,
    from: PocketAt,
    /** At most on the page after the `pages` of the binder: a wide screen shows it beside the last one. */
    to: PocketAt,
    /** What the screen shows in `to`. Null is an empty pocket. When the binder has something else by now, nothing moves and the answer is `changedMeanwhile`. */
    other: VariantId.nullable(),
  }),
  output: z.strictObject({}),
  errors: { notFound, changedMeanwhile },
});

/** Keeps the order on the screen: every card gets the pocket that it has in it, without empty ones in between. */
export const keepOrder = writing({
  name: "collections.keepOrder",
  undo: true,
  input: z.strictObject({ collectionId: CollectionId, order: BinderOrder.exclude(["hand"]) }),
  output: z.strictObject({}),
  errors: { notFound },
});

/** Puts the cards back in the order they came in, and closes the empty pockets. */
export const backToArrival = writing({
  name: "collections.backToArrival",
  undo: true,
  input: z.strictObject({ collectionId: CollectionId }),
  output: z.strictObject({}),
  errors: { notFound },
});
