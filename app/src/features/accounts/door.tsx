"use client";
// What is around the login and the registration: background, language, a page of a binder on wide screens, and one form.
import { createContext, useContext, useState, type ReactNode } from "react";
import { Backdrop } from "@/components/app/backdrop.tsx";
import { BrandName } from "@/components/app/brand-name.tsx";
import { OldPage } from "@/components/app/old-page.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { DoorArt } from "@/components/cards/card-art.tsx";
import { HoverEffect } from "@/components/cards/card-hover.tsx";
import { Toaster } from "@/components/ui/sonner";
import type { Settings } from "@/contracts/settings.ts";
import { TextProvider } from "@/i18n/provider.tsx";
import { useT } from "@/i18n/use-t.ts";
import { keepLook, lookHere } from "@/lib/look.ts";

/** `place` is where the card is in the list of the server, and names its picture. */
export type DoorCard = Parameters<typeof DoorArt>[0]["card"] & { place: number };
type Look = Pick<Settings, "backdrop" | "palette" | "accentHue" | "cardHover" | "uiLang">;
const Now = createContext<{ look: Look; choose: (language: Settings["uiLang"]) => void } | null>(null);

/** In the layout of the two pages, so the language stays from one to the other. Without a session the cookie keeps it, and the page changes at once. */
export function DoorFrame({ look, children }: { look: Look; children: ReactNode }) {
  const [uiLang, setLanguage] = useState(look.uiLang);
  const choose = (language: Settings["uiLang"]) => {
    setLanguage(language);
    document.documentElement.lang = language;
    keepLook({ ...lookHere(), uiLang: language });
  };
  return (
    <TextProvider language={uiLang}>
      <Backdrop look={look} />
      <Now value={{ look: { ...look, uiLang }, choose }}>{children}</Now>
      <Toaster />
      <OldPage />
    </TextProvider>
  );
}

/** One of the two pages. `cards` are nine, by pocket, with null for an empty one. */
export function Door({ cards, footer, children }: { cards: readonly (DoorCard | null)[]; footer: ReactNode; children: ReactNode }) {
  const language = useT("settings.name")("uiLang");
  const names = useT("settings.option.uiLang");
  const { look, choose } = useContext(Now)!;
  return (
    <div className="relative z-10 grid min-h-svh overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(26rem,34rem)]">
      <BinderPage cards={cards} effect={look.cardHover} />
      <main className="relative flex min-w-0 flex-col px-4 py-5 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5"><BrandName /></span>
          <Segmented label={language} value={look.uiLang} onChange={choose} options={[{ value: "it", label: "IT", title: names("it") }, { value: "en", label: "EN", title: names("en") }]} />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 py-8">
          <Panel className="shadow-xl" bodyClassName="flex flex-col gap-5 p-6">{children}</Panel>
          <div className="text-center text-sm">{footer}</div>
        </div>
      </main>
    </div>
  );
}

export function DoorTitle({ title, text }: { title: string; text?: string }) {
  return (
    <div>
      <h1 className="title-wide text-2xl font-semibold text-balance">{title}</h1>
      {text && <p className="mt-1 text-sm text-balance text-muted-foreground">{text}</p>}
    </div>
  );
}

/** The mark of the app at full size. Only decoration. */
function BinderPage({ cards, effect }: { cards: readonly (DoorCard | null)[]; effect: Settings["cardHover"] }) {
  return (
    <div aria-hidden className="relative hidden lg:block">
      <div className="absolute top-1/2 left-1/2 flex w-[min(44rem,90%,80svh)] -translate-x-1/2 -translate-y-1/2 -rotate-6 gap-4 rounded-2xl border bg-card/80 p-4 pl-3 shadow-2xl">
        {/* The holes for the rings. */}
        <div className="flex flex-col justify-around py-10">
          {[0, 1, 2].map((i) => <span key={i} className="size-4 rounded-full border bg-background shadow-inner" />)}
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-3">
          {cards.map((card, i) => (
            <div key={i} className="rounded-lg border bg-muted/50 p-1.5">
              {card ? <HoverEffect effect={effect} shiny><DoorArt place={card.place} card={card} /></HoverEffect> : <div className="aspect-[63/88]" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
