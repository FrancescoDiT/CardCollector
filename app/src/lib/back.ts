// Back, Forward and a reload open a page in its old position and with the data of now.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { reread, whenThere } from "./reread.ts";

/** The address of the page on the screen, and how far down the person is in it. */
let page = "";
let top = 0;
/** Back was pressed, and its page is not on the screen yet. */
let coming = false;
/** How many links were pressed. One that was pressed while the server was asked opens another page, and asking for this one would stop it. */
let links = 0;
/** The other presses. A button can open a page too. */
let presses = 0;
/** The page of Back is held in its position while its blocks arrive, until the person moves. */
let hold: AbortController | null = null;

const now = () => location.pathname + location.search + location.hash;
const samePage = (a: string, b: string) => a.split("#")[0] === b.split("#")[0];

const KEPT = "positions"; // by address, as long as the tab is open
const kept = (): Record<string, number> => JSON.parse(sessionStorage.getItem(KEPT) ?? "{}");
const keep = () => sessionStorage.setItem(KEPT, JSON.stringify({ ...kept(), [page]: top }));

function release() {
  if (!hold) return;
  hold.abort();
  hold = null;
  top = scrollY;
}

/** Goes to the old position, and again each time that the page grows. */
function find() {
  release();
  const { signal } = (hold = new AbortController());
  const position = (top = kept()[page] ?? 0);
  const go = () => scrollTo({ top: position, behavior: "instant" });
  const blocks = new ResizeObserver(go);
  const { style } = document.documentElement;
  style.overflowAnchor = "none"; // the browser would follow a row that changes place when the new data arrive
  const late = setTimeout(release, 10_000);
  signal.addEventListener("abort", () => {
    clearTimeout(late);
    blocks.disconnect();
    style.overflowAnchor = "";
  });
  for (const move of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(move, release, { signal, passive: true });
  go();
  blocks.observe(document.body);
}

/**
 * Once, in the root layout. Next.js keeps the pages of Back as they were. So a kept page is seen at once, and the server is asked for it again behind:
 * without `router.refresh()`, which throws away the other kept pages too. After a change that draws the page again there is none, and Next.js would
 * open the page of Back from the top.
 */
export function useBack() {
  const router = useRouter();
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    const again = () => {
      const [link, press] = [links, presses];
      void whenThere(() => {
        if (coming || links !== link) return;
        if (presses === press) router.replace(location.href, { scroll: false });
        else router.refresh(); // it waits for a page that is on its way, and `replace` would stop it
      }, "back");
    };
    addEventListener("scroll", () => { if (!coming && !hold) top = scrollY; }, { signal, passive: true });
    // The press that leaves a page can write its address too, for example a search that was still being typed.
    addEventListener("click", ({ target }) => {
      if ((target as Element).closest("a[href]")) links++;
      else presses++; // Enter on a button is a click too
      if (!coming) page = now();
    }, { signal });
    // Before Next.js hears it, because a kept page is on the screen already at the end of this event.
    addEventListener("popstate", ({ state }) => {
      if (!coming) keep();
      coming = !samePage(now(), page);
      if (coming) return void setTimeout(() => { if (!coming) again(); }); // still coming: the server was already asked
      page = now();
      if (state) find();
      else history.scrollRestoration = "auto"; // a link to a part of the page
    }, { signal, capture: true });
    addEventListener("pagehide", () => {
      keep();
      history.scrollRestoration = "auto"; // after a reload the page of the server is seen before this code runs
    }, { signal });
    // The browser itself can keep a whole page, for example while the person is on another site.
    addEventListener("pageshow", ({ persisted }) => {
      if (!persisted) return;
      history.scrollRestoration = "manual";
      void reread(router);
    }, { signal });
    return () => stop.abort();
  }, [router]);

  const address = `${usePathname()}?${useSearchParams()}`;
  useLayoutEffect(() => {
    if (samePage(now(), page)) return;
    const opened = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const again = coming || (page === "" && opened?.type !== "navigate");
    if (page && !coming) keep();
    release();
    coming = false;
    history.scrollRestoration = "manual"; // the browser would move the page that goes away
    page = now();
    top = scrollY;
    if (again) find();
  }, [address]);
}

/**
 * Writes in the address what the person has chosen, `useAddress(writeAddress(choices).toString())`, so that Back and a reload find it. It does so when
 * the choices have been still for a moment, or with the next press, and never later: an address written while the next page is on its way cancels the
 * navigation. The server is not asked.
 */
export function useAddress(words: string) {
  useEffect(() => {
    const write = () => {
      stop.abort();
      if (words === location.search.slice(1)) return;
      history.replaceState(null, "", words ? `?${words}` : location.pathname);
      page = now(); // Next.js says it a moment later, and a reload before that would keep the position for the old address
    };
    const stop = new AbortController();
    const later = setTimeout(write, 1200);
    stop.signal.addEventListener("abort", () => clearTimeout(later));
    addEventListener("click", write, { signal: stop.signal, capture: true }); // a link, or a button that opens a page
    addEventListener("popstate", () => stop.abort(), { signal: stop.signal, capture: true }); // the address is already the one of the page of Back
    return () => stop.abort();
  }, [words]);
}
