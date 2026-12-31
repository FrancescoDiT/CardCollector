"use client";
import { SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { BackLink } from "@/components/app/back-link.tsx";
import { Page } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

/** The page of an expansion. `head` and `children` are blocks of the server. */
export function SetScreen({ head, children }: { head: ReactNode; children: ReactNode }) {
  const t = useT("sets");
  return (
    <Page>
      <BackLink href="/sets">{t("back")}</BackLink>
      {head}
      {children}
      <PricesNote />
    </Page>
  );
}

/** The address of a set that does not exist. */
export function LostSet() {
  const t = useT("sets");
  return (
    <Empty className="min-h-[60vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia>
        <EmptyTitle><h1>{t("lost.title")}</h1></EmptyTitle>
        <EmptyDescription>{t("lost.text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AppLink href="/sets" className={cn(buttonVariants())}>{t("back")}</AppLink></EmptyContent>
    </Empty>
  );
}
