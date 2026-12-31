import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TextProvider } from "@/i18n/provider.tsx";
import { Fresh } from "@/lib/live.tsx";
import { lookOf } from "@/lib/look.ts";
import { settingsNow } from "@/server/look.ts";
import { drawing } from "@/server/next.ts";
import { FONTS } from "./fonts.ts";
import "./globals.css";

export const metadata: Metadata = { title: "CardCollector" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const settings = await settingsNow();
  return (
    <html {...lookOf(settings)} className={FONTS}>
      <body className="min-h-svh">
        <Fresh {...(await drawing())}>
          <TextProvider language={settings.uiLang}>{children}</TextProvider>
        </Fresh>
      </body>
    </html>
  );
}
