/** The overview. */
export const home = {
  hello: "Hello, {name}",
  empty: "Your binder is empty. Start from here.",
  add: {
    title: "Add the first cards",
    text: "Search by name or type the code at the bottom of the card. The copies go into the pool, then you decide which collection to put them in.",
  },
  import: { title: "Import a file", text: "If you already keep a list in a spreadsheet or another app." },
  look: {
    title: "Choose how it looks",
    text: "Colours, navigation, card size, background and language.",
  },
  title: "Your collection",
  total: {
    title: "Total value",
    inRange: "in {range}",
    first: "Your history starts on {date}. The chart grows from tomorrow.",
    day: "Day",
  },
  stat: {
    added: "Copies added",
    copies: "Copies owned",
    free: "Free in the pool",
    inCollections: "{n} already in collections",
  },
  games: "By game",
  recent: { title: "Last added", hint: "Newest first" },
  binder: { title: "Most valuable cards", hint: "One binder page, nine pockets" },
  worthALook: { title: "Worth a look", hint: "Price alerts reached and wishes within your limit" },
  collections: { title: "Collections", none: "You have no collections yet.", others: "and {n} more" },
  releases: { title: "Set releases", cards: "{n, plural, one {# card} other {# cards}}", soFar: "{n, plural, one {# card} other {# cards}} so far", none: "No release is known." },
  completion: { title: "Expansion completion", of: "{have} of {places}", none: "The expansions of your cards have no list of cards yet." },
  rarity: { title: "Copies by rarity", none: "No rarity" },
  noneOfGame: { title: "No {game} cards yet", text: "Your cards are in the other games." },
} as const;
