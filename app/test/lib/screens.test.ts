// What can be seen of the shared components without a browser.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createElement as h, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Amount, PricesNote, useMoney } from "@/components/app/amount.tsx";
import { FrameProvider } from "@/components/app/frame.tsx";
import { SETTINGS, startingSettings, type SettingName, type Settings } from "@/contracts/settings.ts";
import { useOptionName, valuesOf, type ListName } from "@/features/settings/options.ts";
import { TextProvider } from "@/i18n/provider.tsx";

type Frame = ComponentProps<typeof FrameProvider>["frame"];
const router = {} as NonNullable<ComponentProps<typeof AppRouterContext>["value"]>;

function drawn(children: ReactNode, frame: Partial<Frame> = {}, settings: Partial<Settings> = {}) {
  const now = { today: "2026-12-24", pricesDay: "2026-12-23", rateOn: null, ...frame, settings: { ...startingSettings, uiLang: "it", currency: "EUR", ...settings } } as Frame;
  const inside = h(TextProvider, { language: now.settings.uiLang, children: h(FrameProvider, { frame: now, save: () => Promise.reject(new Error("nothing is saved here")), children }) });
  return renderToStaticMarkup(h(AppRouterContext, { value: router }, inside)).replace(/\u00a0/g, " ");
}

test("the prices say their day when they are older than yesterday, and dollars the day of their rate", () => {
  expect(drawn(h(PricesNote))).toBe("");
  expect(drawn(h(PricesNote), { pricesDay: "2026-12-24" })).toBe("");
  expect(drawn(h(PricesNote), { pricesDay: null })).toBe("");
  expect(drawn(h(PricesNote), { pricesDay: "2026-12-21" })).toContain("21 dicembre 2026");
  expect(drawn(h(PricesNote), { rateOn: "2026-12-22" })).toContain("22 dicembre 2026");
});

test("with the values hidden no amount is written, also not inside a sentence or a chart", () => {
  const Words = () => Object.values(useMoney()).map((write) => (typeof write === "function" ? write("1234.50") : "")).join(" ");
  const all = h("p", null, h(Amount, { value: "1234.50" }), h(Amount, { value: "-3.00", as: "signed" }), h(Words));
  expect(drawn(all)).toContain("1.234,50 €");
  expect(drawn(all, {}, { hideValues: true })).not.toMatch(/\d/);
});

test("the settings page has a name in both languages for every value that the server accepts", () => {
  const lists = (Object.keys(SETTINGS) as SettingName[]).filter((name) => typeof startingSettings[name] !== "boolean" && name !== "accentHue") as ListName[];
  const Names = () => {
    const nameOf = useOptionName();
    return lists.map((name) => `${name}: ${valuesOf(name).map((value) => nameOf(name, value)).join(", ")}`).join("\n");
  };
  for (const uiLang of ["it", "en"] as const) {
    const lines = drawn(h(Names), {}, { uiLang }).split("\n");
    for (const line of lines) expect(line).toMatch(/^\w+: [^,]+(, [^,]+)+$/);
    expect(lines.join()).not.toMatch(/settings\.|common\.|undefined/);
  }
  for (const name of lists) for (const value of valuesOf(name)) expect(SETTINGS[name].schema.safeParse(value).success).toBe(true);
});
