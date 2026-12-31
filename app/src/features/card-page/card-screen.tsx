"use client";
import { SearchXIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { BackLink } from "@/components/app/back-link.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Page } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/i18n/use-t.ts";
import { useAddress } from "@/lib/back.ts";
import { useLastList } from "@/lib/last-list.ts";
import { Around } from "./screen.ts";

type Blocks = Record<"picture" | "head" | "prices" | "copies" | "movements" | "others", ReactNode>;

/** The page of one card in one expansion. It is there before the card: each block comes at its own time. */
export function CardScreen({ printingId, picture, head, prices, copies, movements, others }: Blocks & { printingId: string }) {
  const t = useT("cardPage");
  const address = useSearchParams();
  const { settings: { defaultRange } } = useFrame();
  const [chosen, choose] = useState(address.get("variant"));
  const [days, chooseDays] = useState(defaultRange);
  const words = new URLSearchParams(address);
  if (chosen) words.set("variant", chosen);
  useAddress(words.toString());
  return (
    <Around value={{ printingId, chosen, choose, days, chooseDays }}>
      <Page>
        <BackLink href={useLastList()}>{t("back")}</BackLink>
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-[14rem_minmax(0,1fr)] lg:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="mx-auto w-full max-w-60 min-w-0 md:max-w-none md:self-start">{picture}</div>
          <div className="flex min-w-0 flex-col gap-(--space-gap)">
            {head}
            {prices}
          </div>
        </div>
        {copies}
        <div className="grid items-start gap-(--space-gap) lg:grid-cols-2">
          {movements}
          {others}
        </div>
        <PricesNote />
      </Page>
    </Around>
  );
}

/** The address of a card that does not exist. */
export function LostCard() {
  const t = useT("cardPage");
  return (
    <Empty className="min-h-[60vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia>
        <EmptyTitle><h1>{t("lost.title")}</h1></EmptyTitle>
        <EmptyDescription>{t("lost.text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AppLink href={useLastList()} className={buttonVariants()}>{t("back")}</AppLink></EmptyContent>
    </Empty>
  );
}
