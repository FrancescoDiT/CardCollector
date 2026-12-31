// The address with which the browser opened the app. The app knows no network and has no address of its own: a number of the house, one of a
// private network, a name, and HTTPS from any proxy work in the same way.
import "server-only";
import { isIP } from "node:net";

/** Two proxies, one behind the other, can write a list. The first word is what the browser asked for, and Next.js reads it in the same way. */
const first = (list: string | null) => list?.split(",")[0]!.trim();

/** What is before the first `/`, as the browser shows it. A proxy says it in `X-Forwarded-Host` and `X-Forwarded-Proto`. Without one Next.js fills them from the request. */
export function openedAt(headers: Headers): URL | null {
  const host = first(headers.get("x-forwarded-host")) || headers.get("host");
  const scheme = first(headers.get("x-forwarded-proto")) === "https" ? "https" : "http";
  return host ? URL.parse(`${scheme}://${host}`) : null;
}

/** The names that have to be written, only when there are some, separated by spaces: `https://cards.example.com`. */
export const PUBLIC: ReadonlySet<string> = new Set((process.env.APP_ORIGIN ?? "").split(/\s+/).filter(Boolean));

/** A number, or a name that nobody can buy. A public name can be made to lead to the server of the house by its owner (DNS rebinding), so it has to be written in `APP_ORIGIN`. */
function ours({ hostname, origin }: URL) {
  return isIP(hostname.replace(/^\[|\]$/g, "")) !== 0 || !hostname.includes(".") || /\.(local|internal|home\.arpa)$/.test(hostname) || PUBLIC.has(origin);
}

/** Whether a request that changes data comes from a page of this app. A missing `Origin` does not. */
export function fromHere(headers: Headers) {
  const address = openedAt(headers);
  return address !== null && headers.get("origin") === address.origin && ours(address);
}

/** With HTTPS the browser itself protects the cookie: only this address can write it, and it never travels in clear. A plain address cannot have that, so it has a name of its own, and HTTPS never reads it. */
export const cookieOf = (address: URL | null) =>
  address?.protocol === "https:" ? ({ name: "__Host-session", secure: true } as const) : ({ name: "cardcollector-session", secure: false } as const);
