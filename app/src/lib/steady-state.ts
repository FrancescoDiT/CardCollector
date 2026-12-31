import { useReducer, type SetStateAction } from "react";

/**
 * `useState` for what a press changes at once and the component takes back while it is drawn, when the answer of the server has it too. React draws a large
 * page in pieces, and a press can come in between. `useState` would count that press from the page that is not on the screen yet, and lose the ones before.
 */
export const useSteadyState = <Value>(first: Value) => useReducer((was: Value, next: SetStateAction<Value>) => (next instanceof Function ? next(was) : next), first);
