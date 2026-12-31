import type { accounts as english } from "../en/accounts.ts";
import type { Same } from "../same.ts";

export const accounts: Same<typeof english> = {
  name: {
    label: "Nome utente",
    required: "Scrivi il tuo nome utente",
    hint: "Da 3 a 30 caratteri: lettere, numeri, punti, trattini e trattini bassi.",
    invalid: "Usa da 3 a 30 lettere, numeri, punti, trattini o trattini bassi. Il primo è una lettera o un numero.",
  },
  password: {
    current: "Password attuale",
    currentRequired: "Scrivi la password che usi ora",
    next: "Nuova password",
    hint: "Almeno {min} caratteri, quelli che vuoi. Mostrala per controllarla.",
    count: "{n, plural, one {# carattere} other {# caratteri}} su {min}",
    enough: "Lunghezza giusta",
    meter: "Lunghezza della password",
  },
  login: {
    new: "Non hai un account?",
    toRegister: "Registrati",
    closed: "L'account è chiuso.",
    maybeClosed: "L'account è chiuso. Se la password era sbagliata, è ancora aperto.",
  },
  forgot: {
    title: "Password dimenticata?",
    text: "L'app non invia email. Chi gestisce il server può impostarti una nuova password con un comando.",
    after: "Le tue carte restano come sono. Tutti i tuoi dispositivi vengono disconnessi.",
    back: "Torna all'accesso",
  },
  register: {
    title: "Crea il tuo account",
    text: "Il raccoglitore parte vuoto. Lo riempi tu con le tue carte.",
    send: "Crea l'account",
    closed: "Registrazione chiusa",
    closedText: "Ora non si possono creare nuovi account. Chiedi a chi gestisce l'app di riaprire la registrazione.",
    have: "Hai già un account?",
  },
  profile: {
    title: "Profilo",
    since: "Iscrizione",
    copies: "Copie",
    collections: "Collezioni",
    saved: "Profilo salvato",
  },
  changePassword: {
    title: "Password",
    send: "Cambia la password",
    done: "Password cambiata. Gli altri tuoi dispositivi sono disconnessi.",
  },
  sessions: {
    title: "Dispositivi collegati",
    name: "{browser} su {system}",
    another: "Altro browser",
    since: "Dal {day}",
    this: "Questo browser, dal {day}",
    end: "Disconnetti",
    endOf: "Disconnetti {name}, dal {day}",
    ended: "{name} è disconnesso",
    alone: "Il tuo account è aperto solo qui.",
  },
  delete: {
    title: "Elimina l'account",
    text: "Non potrai più accedere, ma i tuoi dati restano all'amministratore.",
    question: "Eliminare l'account?",
    lost: "Esci da tutti i dispositivi e non puoi più accedere.",
    kept: "I tuoi dati non si cancellano. Restano all'amministratore, che può:",
    see: "vedere ed esportare i tuoi dati: {copies, plural, one {# copia} other {# copie}}, {collections, plural, one {# collezione} other {# collezioni}}, movimenti e tutto il resto",
    seeEmpty: "vedere il tuo profilo. Il raccoglitore è vuoto.",
    back: "ridarti l'account, se lo chiedi",
    erase: "cancellare tutto per sempre",
  },
};
