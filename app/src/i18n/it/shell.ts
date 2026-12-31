import type { shell as english } from "../en/shell.ts";
import type { Same } from "../same.ts";

export const shell: Same<typeof english> = {
  pages: "Pagine",
  game: "Gioco",
  menuOf: "Menu di {name}",
  signOut: "Esci",
  messages: "Messaggi",
  closeMessage: "Chiudi il messaggio",
  sessionEnded: {
    title: "La tua sessione è finita",
    text: "Accedi di nuovo per continuare. Quello che hai scritto nella pagina è ancora lì.",
    userName: "Nome utente",
    other: "Accedi come un'altra persona",
  },
  notFound: {
    title: "Questa pagina non esiste",
    text: "L'indirizzo è sbagliato, oppure quello che c'era qui non c'è più.",
    back: "Vai alla panoramica",
  },
};
