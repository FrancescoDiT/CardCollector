import type { yourData as english } from "../en/your-data.ts";
import type { Same } from "../same.ts";

export const yourData: Same<typeof english> = {
  text: "Il file JSON è una copia completa da conservare, il CSV è una tabella da leggere o modificare.",
  download: { everything: "Scarica JSON", cards: "Scarica CSV" },
  everything: {
    title: "Copia completa",
    hint: "{copies, plural, one {# copia} other {# copie}} di tutti i giochi, con movimenti, collezioni, set personalizzati, desideri, avvisi, posti e impostazioni. Delle foto ci sono solo i nomi.",
    nothing: "Non c'è ancora niente da esportare.",
  },
  cards: {
    title: "Tabella delle carte",
    hint: "{kinds, plural, one {# tipo di copia} other {# tipi di copia}} per versione, lingua e condizione. Si apre con Excel, Numbers e Google Fogli.",
    nothing: "Non ci sono ancora carte da esportare.",
  },
  import: { title: "Importazione da file", hint: "Aggiungi tante carte insieme da un file CSV." },
  beforeDeletion: "Se vuoi tenere una copia delle tue carte, esportale prima.",
};
