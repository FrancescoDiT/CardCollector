"use client";
import type { ReactNode } from "react";
import { IntlProvider } from "use-intl/react";
import { TEXTS, type Language } from "./texts.ts";

/**
 * Around every page, in the root layout. The texts are in the files of the app, which the browser keeps, and not in the page: the page is drawn again
 * after every change, and would carry them each time.
 */
export function TextProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <IntlProvider locale={language} messages={TEXTS[language]} timeZone="Europe/Rome">{children}</IntlProvider>;
}
