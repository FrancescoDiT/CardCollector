// How the app looks: what the root layout writes on `html`, and the cookie that keeps it for the pages where nobody is signed in (WU-42, step 7).
import type { CSSProperties } from "react";
import { settingsFrom, settingsThat, type Settings } from "@/contracts/settings.ts";

type Look = Pick<Settings, "uiLang" | "mode" | "palette" | "accentHue" | "font" | "radius" | "density" | "backdrop">;

/** What the root layout writes on `html`. The style sheet reads it, so the first picture is right without a script, also with the mode of the system. */
export const lookOf = ({ uiLang, mode, palette, accentHue, font, radius, density, backdrop }: Look) => ({
  lang: uiLang,
  "data-mode": mode,
  "data-palette": palette,
  "data-font": font,
  "data-radius": radius,
  "data-density": density,
  "data-backdrop": backdrop,
  style: accentHue === null ? undefined : ({ "--ah": accentHue } as CSSProperties),
});

/** The same on the page that is already open. */
export function showLook(look: Look) {
  const { style: _, ...attributes } = lookOf(look);
  const page = document.documentElement;
  for (const [name, value] of Object.entries(attributes)) page.setAttribute(name, value);
  showAccent(look.accentHue);
}
/** Only the accent, for the slider that is still moving. */
export function showAccent(hue: number | null) {
  const { style } = document.documentElement;
  if (hue === null) style.removeProperty("--ah");
  else style.setProperty("--ah", String(hue));
}

/** The name is long because the programs on the same number share their cookies. */
export const LOOK = "cardcollector-look";
const atLogin = (settings: Readonly<Record<string, unknown>>) => Object.fromEntries(settingsThat("atLogin").map((name) => [name, settings[name]]));

/** Look and language, and nothing about the person. For a year. */
export function keepLook(settings: Settings) {
  document.cookie = `${LOOK}=${encodeURIComponent(JSON.stringify(atLogin(settings)))}; path=/; max-age=31536000; samesite=lax`;
}

/** The settings of the cookie. Whatever is written there, each one has a value that the app knows, and only the look is read. */
export function lookFrom(cookie: string | undefined): Settings {
  try {
    return settingsFrom(atLogin(Object(JSON.parse(decodeURIComponent(cookie ?? "")))));
  } catch {
    return settingsFrom({});
  }
}
/** The same in the browser, for a page that the server did not draw. */
export const lookHere = () => lookFrom(new RegExp(`(?:^|; )${LOOK}=([^;]*)`).exec(document.cookie)?.[1]);
