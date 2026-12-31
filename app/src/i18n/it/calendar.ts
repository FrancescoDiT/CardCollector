import type { calendar as english } from "../en/calendar.ts";
import type { Same } from "../same.ts";

export const calendar: Same<typeof english> = {
  name: "Uscite delle espansioni",
  set: "Espansione {game}, codice {code}.",
  setWithoutCode: "Espansione {game}.",
  cards: "{n, plural, one {# carta} other {# carte}}.",
  cardsSoFar: "{n, plural, one {# carta rivelata} other {# carte rivelate}} finora.",
};
