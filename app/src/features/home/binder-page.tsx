"use client";
import type { ReactNode } from "react";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { CardBone, WordBone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { LangTag } from "@/components/cards/card-tile.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { topCards } from "@/contracts/overview.ts";
import { useT } from "@/i18n/use-t.ts";

/** Three by three pockets. */
function Pockets({ children }: { children: ReactNode }) {
  const t = useT("home.binder");
  return <Panel title={t("title")} description={t("hint")}><ul className="grid grid-cols-3 gap-2 rounded-lg bg-background/60 p-2">{children}</ul></Panel>;
}
const PRICE = "collector-line mt-1 flex justify-center gap-1.5 text-xs";

export function BinderPage({ items }: OutputOf<typeof topCards>) {
  return (
    <Pockets>
      {items.map(({ holdingId, printing, lang, price }) => (
        <li key={holdingId} className="min-w-0">
          <AppLink prefetch={false} href={`/cards/${printing.printingId}`} className="block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
            <CardHover shiny><CardArt card={printing} /></CardHover>
            {/* The same card can be here twice, once for each language. */}
            <span className={PRICE}><LangTag lang={lang} /><Price value={price} /></span>
          </AppLink>
        </li>
      ))}
    </Pockets>
  );
}

export const BinderPageBones = () => (
  <Pockets>{Array.from({ length: 9 }, (_, i) => <li key={i} aria-hidden><CardBone /><span className={PRICE}><WordBone chars={9} /></span></li>)}</Pockets>
);
