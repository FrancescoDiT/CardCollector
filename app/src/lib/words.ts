// The rule for the words of a search. The browser uses it on what it has already, and the server makes conditions with it (src/server/sql/search.ts).

/** Without capital letters, accents, apostrophes, dots and colons, and without a slash between two letters: "D/D/D" is "ddd". The same as `catalog.plain` of the database. */
export const plain = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.:]/g, "").replace(/([a-z])\/(?=[a-z])/g, "$1");

/** The words of a query. A number and its total are one word, "199 / 165" and "TG06 / TG30" too. */
export const wordsOf = (query: string) => plain(query).replace(/(\d)\s*\/\s*(?=[a-z]*\d)/g, "$1/").split(/[\s-]+/).filter(Boolean);

/** A code without separators, and without the total of the set that follows the slash. */
export const bareCode = (code: string) => plain(code.split("/")[0]!).replace(/[^a-z0-9]/g, "");
