"use client";
import { useSyncExternalStore } from "react";
import { Failed, known } from "@/components/app/later.tsx";
import { startingSettings, type Settings } from "@/contracts/settings.ts";
import { TextProvider } from "@/i18n/provider.tsx";
import { lookHere, lookOf } from "@/lib/look.ts";
import { loadAgain } from "@/lib/reread.ts";
import { FONTS } from "./fonts.ts";
import "./globals.css";

let read: { cookie: string; settings: Settings } | null = null;
/** The look of the cookie, the same object until the cookie changes. */
function lookNow() {
  if (read?.cookie !== document.cookie) read = { cookie: document.cookie, settings: lookHere() };
  return read.settings;
}

/** In place of everything, also of the root layout, for example without a database. Nobody draws the page again here, so the button loads it. */
export default function AppFailed({ error }: { error: Error }) {
  const settings = useSyncExternalStore(() => () => {}, lookNow, () => startingSettings);
  return (
    <html {...lookOf(settings)} className={FONTS}>
      <body className="grid min-h-svh place-items-center p-4">
        <TextProvider language={settings.uiLang}><Failed {...known(error)} again={loadAgain} /></TextProvider>
      </body>
    </html>
  );
}
