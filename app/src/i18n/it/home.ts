import type { home as english } from "../en/home.ts";
import type { Same } from "../same.ts";

export const home: Same<typeof english> = {
  hello: "Ciao, {name}",
  empty: "Il tuo raccoglitore è vuoto. Comincia da qui.",
  add: {
    title: "Aggiungi le prime carte",
    text: "Cerca per nome o scrivi il codice in fondo alla carta. Le copie entrano nel pool, poi decidi in quale collezione metterle.",
  },
  import: { title: "Importa un file", text: "Se hai già un elenco in un foglio di calcolo o in un'altra app." },
  look: {
    title: "Scegli l'aspetto",
    text: "Colori, navigazione, dimensione delle carte, sfondo e lingua.",
  },
  title: "La tua collezione",
  total: {
    title: "Valore totale",
    inRange: "in {range}",
    first: "Il tuo storico parte dal {date}. Il grafico cresce da domani.",
    day: "Giorno",
  },
  stat: {
    added: "Copie aggiunte",
    copies: "Copie possedute",
    free: "Libere nel pool",
    inCollections: "{n} già in collezioni",
  },
  games: "Per gioco",
  recent: { title: "Ultime aggiunte", hint: "Dalla più recente" },
  binder: { title: "Le carte di maggior valore", hint: "Una pagina di raccoglitore, nove tasche" },
  worthALook: { title: "Da guardare", hint: "Avvisi di prezzo scattati e desideri entro il limite" },
  collections: { title: "Collezioni", none: "Non hai ancora collezioni.", others: "{n, plural, one {e un'altra} other {e altre #}}" },
  releases: { title: "Uscite delle espansioni", cards: "{n, plural, one {# carta} other {# carte}}", soFar: "{n, plural, one {# carta} other {# carte}} finora", none: "Non si conosce nessuna uscita." },
  completion: { title: "Completamento espansioni", of: "{have} di {places}", none: "Le espansioni delle tue carte non hanno ancora un elenco delle carte." },
  rarity: { title: "Copie per rarità", none: "Senza rarità" },
  noneOfGame: { title: "Ancora nessuna carta {game}", text: "Le tue carte sono negli altri giochi." },
};
