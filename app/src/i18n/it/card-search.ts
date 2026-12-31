import type { cardSearch as english } from "../en/card-search.ts";
import type { Same } from "../same.ts";

export const cardSearch: Same<typeof english> = {
  label: "Nome o codice della carta",
  placeholder: "Charizard, Drago Bianco, LOB-005",
  results: "Carte trovate",
  count: "{n, plural, one {# carta trovata} other {# carte trovate}}",
  first: "{n} carte trovate, ecco le prime {shown}",
  none: "Nessuna carta per \"{query}\"",
  noneHint: "Controlla come è scritto, o scrivi espansione e numero, per esempio {example}.",
  elsewhere: "{n, plural, one {# trovata negli altri giochi} other {# trovate negli altri giochi}}",
  everywhere: "Cerca in tutti i giochi",
  from: "da {price}",
  owned: "Ne hai {n}",
};
