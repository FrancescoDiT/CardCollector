import type { deletedUsers as english } from "../en/deleted-users.ts";
import type { Same } from "../same.ts";

export const deletedUsers: Same<typeof english> = {
  text: "Account chiusi da chi li usava o da te. Nessuno può più accedere, e i dati restano qui finché non li cancelli.",
  back: "Utenti eliminati",
  closedOn: "Chiuso il {day}",
  dates: "Aperto il {opened}. Chiuso il {closed}.",
  lastNight: "I valori sono quelli dell'ultima notte.",
  leftOut: "{n} senza prezzo",
  empty: {
    title: "Nessun account è chiuso",
    text: "Quando qualcuno elimina il proprio account, o lo chiudi tu, compare qui con le sue carte e le sue collezioni.",
  },
  gone: "Nel frattempo questo account è stato riattivato o cancellato in un'altra finestra",
  view: { label: "Che cosa guardare", cards: "Carte", collections: "Collezioni", movements: "Movimenti" },
  total: { value: "Valore di oggi", copies: "Copie", cards: "Carte diverse", collections: "Collezioni" },
  column: { card: "Carta", set: "Espansione", collections: "Collezioni", copies: "Copie", kind: "Tipo", price: "Prezzo per copia" },
  cards: {
    none: "Questo account non ha carte",
    search: "Cerca tra queste carte",
    notFound: "Nessuna carta trovata",
    notFoundText: "Prova con un altro nome, codice o espansione.",
    photo: "Foto {n} di {name}, in una nuova scheda",
  },
  collections: { none: "Questo account non ha collezioni", completes: "Completa {set}", created: "Creata il {day}", setCreated: "Creato il {day}" },
  movements: { none: "Questo account non ha movimenti" },
  export: { open: "Esporta", everything: "Copia completa, senza le foto (JSON)", cards: "Tabella delle carte (CSV)" },
  reactivate: {
    open: "Riattiva",
    question: "Riattivare l'account di {name}?",
    text: "{name} accede di nuovo con lo stesso nome utente e la stessa password, e ritrova carte, collezioni e impostazioni com'erano. Solo l'indirizzo del calendario va creato di nuovo. Se la password è persa, puoi impostarne una nuova con un comando sul server.",
    done: "{name} può accedere di nuovo",
  },
  erase: {
    open: "Cancella per sempre",
    question: "Cancellare per sempre l'account di {name}?",
    lost: "Si cancellano {copies, plural, =0 {profilo,} one {profilo, # copia,} other {profilo, # copie,}} collezioni, set personalizzati, movimenti, desideri e foto. Non si può annullare.",
    kept: "Il nome utente torna libero. Le copie notturne del database conservano questi dati ancora per circa 12 mesi. Il backup del server, che ha anche le foto, li conserva finché lo dicono le sue impostazioni.",
    password: "La tua password",
    done: "L'account di {name} è cancellato per sempre",
  },
};
