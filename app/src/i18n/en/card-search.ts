/** The search that picks a card of the whole catalogue. */
export const cardSearch = {
  label: "Card name or code",
  placeholder: "Charizard, Drago Bianco, LOB-005",
  results: "Cards found",
  count: "{n, plural, one {# card found} other {# cards found}}",
  first: "{n} cards found, here are the first {shown}",
  none: "No card for \"{query}\"",
  noneHint: "Check the spelling, or write set and number, for example {example}.",
  elsewhere: "{n, plural, other {# found in the other games}}",
  everywhere: "Search all games",
  from: "from {price}",
  owned: "You have {n}",
} as const;
