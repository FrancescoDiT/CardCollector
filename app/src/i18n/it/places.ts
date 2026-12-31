import type { places as english } from "../en/places.ts";
import type { Same } from "../same.ts";

export const places: Same<typeof english> = {
  title: "Posti",
  text: "Dove tieni le carte in casa. Le copie libere hanno un posto loro, quelle in una collezione stanno dove sta la collezione.",
  new: "Nuovo posto",
  none: "Nessun posto",
  withoutPlace: "Copie senza un posto",
  inside: "{n, plural, one {collezione: {names}} other {collezioni: {names}}}",
  empty: { title: "Ancora nessun posto", text: "Aggiungi una scatola, un raccoglitore o una vetrina, poi indica cosa c'è dentro dalla pagina di una carta o di una collezione." },
  kind: { title: "Tipo", box: "Scatola", binder: "Raccoglitore", display: "Vetrina" },
  form: { name: "Nome", example: "Scatola 3", required: "Scrivi un nome", add: "Aggiungi posto", edit: "Modifica posto" },
  added: "Posto aggiunto: {name}",
  changed: "Posto modificato: {name}",
  editOf: "Modifica {name}",
  deleteOf: "Elimina {name}",
  delete: {
    title: "Eliminare \"{name}\"?",
    text: "{n, plural, =0 {Qui non c'è nessuna copia.} one {# copia resta senza un posto. La carta resta tua.} other {# copie restano senza un posto. Le carte restano tue.}}",
    collections: "{n, plural, one {Collezione tenuta qui: {names}.} other {Collezioni tenute qui: {names}.}}",
    yes: "Elimina posto",
    done: "Posto eliminato: {name}",
  },
  current: "{what}: {place}",
  spot: "Punto preciso",
  spotExample: "Fila 2, pagina 12",
  space: { title: "Foto delle tue copie", none: "Ancora nessuna foto. Si aggiungono dalla pagina di una carta.", some: "{n, plural, one {# foto} other {# foto}}, {size}" },
};
