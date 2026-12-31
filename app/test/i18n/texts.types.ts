// Only compiled, never run: a key or a value that does not exist stops the type check, in the browser and on the server.
import type { Same } from "@/i18n/same.ts";
import { textsIn } from "@/i18n/texts.ts";
import type { useT } from "@/i18n/use-t.ts";

const t = textsIn("it", "common");
declare const inBrowser: ReturnType<typeof useT<"common.nav">>;

t("nav.home");
t("copies", { n: 3 });
inBrowser("home");
// @ts-expect-error: no such key
t("nav.homes");
// @ts-expect-error: no such key in this part
inBrowser("copies");
// @ts-expect-error: without its value
t("copies");
// @ts-expect-error: a value with another name
t("copies", { count: 3 });
// @ts-expect-error: no such feature
textsIn("it", "nothing");

type English = { readonly title: "Places"; readonly kind: { readonly box: "Box" } };
export const whole: Same<English> = { title: "Posti", kind: { box: "Scatola" } };
// @ts-expect-error: a key is missing in the other language
export const missing: Same<English> = { title: "Posti", kind: {} };
// @ts-expect-error: a key is only in the other language
export const extra: Same<English> = { title: "Posti", text: "Dove tieni le carte", kind: { box: "Scatola" } };
