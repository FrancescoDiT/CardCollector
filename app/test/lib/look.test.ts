import { expect, test, vi } from "vitest";
import { startingSettings } from "@/contracts/settings.ts";
import { gameIn, withGame } from "@/lib/game.ts";
import { keepLook, LOOK, lookFrom } from "@/lib/look.ts";

test("the cookie keeps the look and the language, and nothing about the person", () => {
  const page = { cookie: "" };
  vi.stubGlobal("document", page);
  keepLook({ ...startingSettings, mode: "dark", uiLang: "it", accentHue: null, hideValues: true, currency: "USD" });
  vi.unstubAllGlobals();
  const value = new RegExp(`^${LOOK}=([^;]*)`).exec(page.cookie)![1]!;
  expect(decodeURIComponent(value)).not.toMatch(/hideValues|currency|keepCopies/);
  expect(lookFrom(value)).toEqual({ ...startingSettings, mode: "dark", uiLang: "it", accentHue: null });
});

test("whatever is in the cookie, the look is one that the app knows", () => {
  for (const cookie of [undefined, "", "%", "null", "7", "[]", encodeURIComponent('{"mode":"pink","accentHue":900}')]) expect(lookFrom(cookie)).toEqual(startingSettings);
  expect(lookFrom(encodeURIComponent('{"mode":"pink","radius":"round","hideValues":true}'))).toEqual({ ...startingSettings, radius: "round" });
});

test("a link carries the chosen game, and one that says its own keeps it", () => {
  expect(withGame("/sets", "magic")).toBe("/sets?game=magic");
  expect(withGame("/cards?order=name#top", "magic")).toBe("/cards?order=name&game=magic#top");
  expect(withGame("/cards?game=pokemon", "magic")).toBe("/cards?game=pokemon");
  expect(withGame("/sets", null)).toBe("/sets");
  expect([gameIn({ game: "magic" }), gameIn({ game: ["magic", "yugioh"] }), gameIn({ game: "chess" }), gameIn({})]).toEqual(["magic", "yugioh", null, null]);
});
