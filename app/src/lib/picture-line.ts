// The pictures that this page asks for, three at a time, symbols and logos too. A browser opens six connections to the app, and a picture that waits for its
// source keeps one: with all of them busy a search would wait too (tried).

const AT_ONCE = 3;
/** After this a picture gives its place to the next one, so a source that does not answer holds nobody back. The server goes on with the copy. */
const PATIENCE = 1000;

/** Somebody on the page who shows a picture. `near` is on the screen or close to it. `fail` is called when there is none, or its source does not answer. */
export type Asker = { near: boolean; fail: () => void };
type Wanted = { address: string; askers: Set<Asker>; request: HTMLImageElement | null; late: boolean; timer?: ReturnType<typeof setTimeout> };

/** By address, in the order of the line. Who shows the same picture waits for the same request. */
const wanted = new Map<string, Wanted>();
/** What has arrived in this visit, which the browser keeps, and how many times it was replaced. */
const versions = new Map<string, number>();
const listeners = new Set<() => void>();

/** 0 until the picture has arrived, then another number each time that there is a new one at the same address. For `useSyncExternalStore`. */
export const versionOf = (address: string) => versions.get(address) ?? 0;
export function onArrival(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function arrived(address: string) {
  versions.set(address, versionOf(address) + 1);
  for (const listener of listeners) listener();
}

function stop(one: Wanted) {
  clearTimeout(one.timer);
  if (one.request) one.request.onload = one.request.onerror = null;
  one.request?.removeAttribute("src"); // Chromium goes on with the request of an image that nobody shows any more, and its connection stays busy
  Object.assign(one, { request: null, late: false });
}

function ask(one: Wanted) {
  const end = (tell: () => void) => () => {
    clearTimeout(one.timer);
    wanted.delete(one.address);
    tell();
    next();
  };
  one.request = new Image();
  one.request.onload = end(() => arrived(one.address));
  one.request.onerror = end(() => { for (const { fail } of one.askers) fail(); });
  one.request.src = one.address;
  one.timer = setTimeout(() => {
    one.late = true;
    next();
  }, PATIENCE);
}

function next() {
  // One that gives its place back here waits for another turn, or the late ones would only change places with each other.
  for (const first of [...wanted.values()].filter(({ request }) => !request)) {
    const asked = [...wanted.values()].filter(({ request }) => request);
    if (asked.length >= AT_ONCE) {
      const late = asked.find((one) => one.late);
      if (!late) return;
      stop(late);
      wanted.delete(late.address);
      join(late); // at the end of the line
    }
    ask(first);
  }
}
/** Only who is close to the screen stands in the line. */
function join(one: Wanted) {
  for (const asker of one.askers) if (!asker.near) one.askers.delete(asker);
  if (one.askers.size > 0) wanted.set(one.address, one);
}

/** The picture is on the screen or close to it: it goes in the line. */
export function want(address: string, asker: Asker) {
  asker.near = true;
  const one = wanted.get(address) ?? { address, askers: new Set(), request: null, late: false };
  one.askers.add(asker);
  wanted.set(address, one);
  next();
}

/** It went far from the screen, for example after a fast scroll. It leaves the line, or keeps its place when it was already asked: the server is at work on it. */
export function passBy(address: string, asker: Asker) {
  asker.near = false;
  if (!wanted.get(address)?.request) leave(address, asker);
}

/** Nobody shows it any more. */
export function leave(address: string, asker: Asker) {
  const one = wanted.get(address);
  if (!one?.askers.delete(asker) || one.askers.size > 0) return;
  stop(one);
  wanted.delete(address);
  next();
}

/** After a yes of `images.readAgain`: the browser keeps a picture for a week, so it has to be told to ask for these again. They change wherever they are on the page. */
export async function readPicturesAgain(addresses: readonly string[]) {
  await Promise.all(addresses.map(async (address) => {
    const answer = await fetch(address, { cache: "reload" }).catch(() => null);
    if (!answer?.ok) return;
    await answer.arrayBuffer(); // it is kept only when it has all arrived
    arrived(address);
  }));
}
