import type { history as english } from "../en/history.ts";
import type { Same } from "../same.ts";

export const history: Same<typeof english> = {
  title: "Movimenti",
  summary: "{rows, plural, one {# movimento} other {# movimenti}}, {copiesIn, plural, one {# copia} other {# copie}} in entrata e {copiesOut} in uscita",
  search: "Cerca per nome o codice",
  kind: "Tipo di movimento",
  everyKind: "Tutti i tipi",
  period: "Periodo",
  always: "Sempre",
  today: "Oggi",
  yesterday: "Ieri",
  dayIn: "{n} in entrata",
  dayOut: "{n} in uscita",
  noAmount: "Senza importo",
  noRate: "Manca il cambio di quel giorno",
  each: "{price} l'una",
  cancel: "Annulla questo movimento: {what}",
  cancelled: "Movimento annullato: {what}",
  openCard: "Apri la carta",
  more: "{n, plural, one {Mostra un altro} other {Mostra altri #}}",
  file: {
    title: "Importazione da file",
    named: "Importazione di {name}",
    rows: "{n, plural, one {# movimento} other {# movimenti}}",
    shown: "Righe mostrate: {shown} su {total}",
    dates: "Date dal {from} al {to}",
    open: "Mostra le carte di questa importazione",
    close: "Nascondi le carte di questa importazione",
    cancel: "Annulla l'importazione",
    cancelled: "{copies, plural, one {Importazione annullata: # copia} other {Importazione annullata: # copie}}",
    hint: "Non è stato annullato niente. Libera prima quelle copie, oppure apri l'importazione e annulla le altre righe una per una.",
  },
  empty: {
    title: "Ancora nessun movimento",
    text: "Qui trovi ogni copia che entra o esce, con la data e l'importo.",
  },
  none: {
    title: "Nessun movimento con questi filtri",
    text: "Prova un altro periodo, o togli i filtri.",
    clear: "Togli i filtri",
  },
};
