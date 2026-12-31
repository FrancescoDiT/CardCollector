/** The files that a person can keep, in the settings and before the account is deleted. */
export const yourData = {
  text: "The JSON file is a complete copy to keep, the CSV file is a table to read or edit.",
  download: { everything: "Download JSON", cards: "Download CSV" },
  everything: {
    title: "Complete copy",
    hint: "{copies, plural, one {# copy} other {# copies}} from every game, with history, collections, custom sets, wishlist, alerts, places and settings. Of the photos there are only the names.",
    nothing: "There is nothing to export yet.",
  },
  cards: {
    title: "Table of the cards",
    hint: "{kinds, plural, one {# kind of copy} other {# kinds of copy}} by version, language and condition. It opens in Excel, Numbers and Google Sheets.",
    nothing: "There are no cards to export yet.",
  },
  import: { title: "Import from a file", hint: "Add many cards at once from a CSV file." },
  beforeDeletion: "To keep a copy of your cards, export them first.",
} as const;
