import type { binder as english } from "../en/binder.ts";
import type { Same } from "../same.ts";

export const binder: Same<typeof english> = {
  region: "Pagine del raccoglitore",
  page: "Pagina {page} di {pages}",
  pages: "Pagine {left} e {right} di {pages}",
  previous: "Pagine precedenti",
  next: "Pagine successive",
  keys: "Sfoglia con le frecce della tastiera",
  copies: "{n} copie in questa tasca",
  hidden: "Il posto di una carta {game}",
  add: "Aggiungi dal pool",
  take: "Togli",
  takeOne: "Togli {name} dalla collezione",
  takeSome: "Scegli quante copie di {name} togliere",
  inside: "In {collection}",
  missing: "{number} {name}, ti manca",
  missingFree: "{number} {name}, manca qui. Ne hai una copia libera: mettila dentro",
  missingInside: "{number} {name}, manca qui. La tua copia è in \"{collection}\"",
  inHand: "Hai in mano \"{name}\". Le frecce scelgono la tasca, Invio la posa, Esc la lascia dov'era.",
  at: {
    card: "Pagina {page}, tasca {pocket}: {name}",
    missing: "Pagina {page}, tasca {pocket}: {name}, ti manca",
    empty: "Pagina {page}, tasca {pocket}: vuota",
    unread: "Pagina {page}, tasca {pocket}: in arrivo",
  },
};
