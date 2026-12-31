import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** The tabs of this browser tell each other who has signed in, because they share the cookie. */
const KEY = "cardcollector-person";
export const atTheDoor = (path: string) => path === "/login" || path === "/register";
const inStorage = (userId: string) => { try { localStorage.setItem(KEY, userId); } catch { /* without it the server still refuses what the page sends */ } };

/**
 * A tab belongs to the first person for whom it was drawn. When somebody else signs in, here or in another tab, it loads itself again: what it shows,
 * what was typed in it and the pages that it keeps for Back are of the person before. A sign out alone says nothing, so what was typed stays.
 * The login and the registration belong to nobody: they open the next page by themselves, and loading them again would stop it.
 */
export function useOnePerson(drawnFor: string | null) {
  const door = atTheDoor(usePathname());
  const [person, setPerson] = useState(door ? null : drawnFor);
  if (!door && person === null && drawnFor !== null) setPerson(drawnFor);
  useEffect(() => {
    if (door || person === null) return;
    if (drawnFor !== null && drawnFor !== person) return location.reload();
    const look = () => {
      try {
        const last = localStorage.getItem(KEY);
        if (last !== null && last !== person) location.reload();
      } catch { /* the same */ }
    };
    const awake = ({ persisted }: PageTransitionEvent) => { if (persisted) look(); }; // a page that the browser had put to sleep has heard nothing
    if (drawnFor !== null) inStorage(person);
    addEventListener("storage", look);
    addEventListener("pageshow", awake);
    return () => {
      removeEventListener("storage", look);
      removeEventListener("pageshow", awake);
    };
  }, [door, person, drawnFor]);
}
