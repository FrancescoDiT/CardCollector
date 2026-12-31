// Asks the server for the page again, only when nothing on the screen gets lost by it.
import { BUILD } from "./asked.ts";
import { appUpdated, isMine } from "./build.ts";
import { forWhom } from "./calls.ts";

type Router = { refresh: () => void };
/** "here": the page can be asked for. The others are the codes of the reason why not. */
export type There = "here" | "noAnswer" | "signedOut" | "oldPage";

/** What is still to ask, by its name: the newest question of each kind. */
const waiting = new Map<string, () => void>();
let next: ReturnType<typeof setTimeout> | undefined;
let listens = false;

async function server(): Promise<There> {
  try {
    const answer = await fetch("/api/health", { cache: "no-store", headers: forWhom(), signal: AbortSignal.timeout(10_000) });
    const build = answer.headers.get(BUILD);
    if (build === null || (!answer.ok && answer.status !== 401)) return "noAnswer"; // a proxy with a page of its own, or no database
    if (isMine(build)) return answer.ok ? "here" : "signedOut";
    appUpdated();
    return "oldPage";
  } catch {
    return "noAnswer";
  }
}

async function look(): Promise<There> {
  const there = await server();
  clearTimeout(next);
  if (there === "here") {
    const all = [...waiting.values()];
    waiting.clear();
    for (const ask of all) ask();
  } else if (there === "noAnswer" && waiting.size > 0) {
    next = setTimeout(look, 5000);
    if (!listens) addEventListener("online", () => { if (waiting.size > 0) void look(); });
    listens = true;
  }
  return there;
}

/**
 * The router of Next.js loads the address from the start when its request gets no answer, or the answer of another build of the app, and `pageData` goes to
 * the login when the session has ended. Each of the three takes away what was typed. So a small answer is asked for first (`health` in
 * src/server/next.ts), and `ask` is called only after a good one.
 * Without an answer the page stays as it is, and the server is looked for every five seconds, and when the connection is back, until there is one. Then
 * `ask` is called, once for each `name`. After `signedOut` and `oldPage` nobody asks any more by itself: the next press opens the small window (WU-22), or
 * the shell offers to load the page again (WU-21, step 10).
 */
export function whenThere(ask: () => void, name = "page"): Promise<There> {
  waiting.set(name, ask);
  return look();
}

/** In place of `router.refresh()`, everywhere. */
export const reread = (router: Router) => whenThere(() => router.refresh());

/** Loads the page from the start, for the button of `oldPage`. Without an answer the browser would put its own error page in place of the app. */
export async function loadAgain(): Promise<There> {
  const there = await server();
  if (there === "noAnswer") return there;
  location.reload();
  return "here";
}
