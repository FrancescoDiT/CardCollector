import type { exportFile as english } from "../en/export-file.ts";
import type { Same } from "../same.ts";

export const exportFile: Same<typeof english> = {
  columns: {
    game: "Gioco",
    setCode: "Codice espansione",
    set: "Espansione",
    number: "Numero",
    name: "Nome inglese",
    nameIt: "Nome italiano",
    rarity: "Rarità",
    finish: "Finitura",
    edition: "Edizione",
    detail: "Dettaglio",
    language: "Lingua",
    condition: "Condizione",
    quantity: "Quantità",
    free: "Copie libere",
    price: "Prezzo in {currency}",
    paid: "Pagato in media in {currency}",
    added: "Aggiunta il",
    collections: "Collezioni",
    place: "Posto delle copie libere",
    placeNote: "Nota sul posto",
  },
};
