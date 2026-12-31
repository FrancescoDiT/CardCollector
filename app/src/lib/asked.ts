/** The header with the address of the page that was asked for. `proxy.ts` writes it. */
export const ASKED = "x-asked-page";
/** The header with the person for whom the page was drawn. `calls.ts` writes it. */
export const DRAWN_FOR = "x-drawn-for";
/** The header of `GET /api/health` with the build of the app that is running. */
export const BUILD = "x-app-build";

/** The address to open after the login, `pageAfterLogin(to, location.origin)`: only one of this app. `//x`, `/\x` and a line break after the slash lead to another site, so the text alone does not say it. */
export function pageAfterLogin(to: string | null, origin: string) {
  try {
    const address = new URL(to ?? "/", origin);
    return address.origin === origin ? address.href : origin;
  } catch {
    return origin;
  }
}
