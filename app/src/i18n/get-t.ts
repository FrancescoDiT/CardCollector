import "server-only";
import { formatIn } from "@/lib/format.ts";
import { settingsNow } from "@/server/look.ts";
import { textsIn, type Language, type Part } from "./texts.ts";

/** The language of who is asking. When nobody is signed in it is the one of the last person of this browser, or English. */
export const languageNow = async (): Promise<Language> => (await settingsNow()).uiLang;

/** The texts for a block of the server: `const t = await getT("common")`. */
export const getT = async <const Of extends Part>(part: Of) => textsIn(await languageNow(), part);

/** Numbers and days in a block of the server: `(await getFormat()).dayLong(day)`. Never an amount: that is `<Amount value={…}/>`, which the browser can cover. */
export const getFormat = async () => formatIn(await languageNow());
