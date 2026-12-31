"use client";
import { ArrowLeftIcon, HeartOffIcon } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Page, PageHeader, Panel } from "@/components/app/panel.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { add, form } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { CopyForm, type Wish } from "./copy-form.tsx";
import { DayPanel } from "./day-panel.tsx";
import type { ChosenDay } from "./days.ts";
import { useWayBack, WISHES } from "./way-back.ts";

const Now = createContext<{ day: ChosenDay; leave: () => void } | null>(null);

/** One wish that becomes a copy: only that one, already filled in. Then the app goes back to where the person was. `children` is the block `WishForm`. */
export function AddWishScreen({ counts, children }: { counts: ReactNode; children: ReactNode }) {
  const t = useT("copies");
  const leave = useWayBack();
  const [day, setDay] = useState<ChosenDay>(null);
  return (
    <Page>
      <Button variant="ghost" size="sm" className="-ml-2.5 self-start text-muted-foreground" onClick={leave}><ArrowLeftIcon />{t("wish.leave")}</Button>
      <PageHeader title={t("wish.title")} description={t("wish.text")} />
      <div className="flex max-w-4xl flex-col gap-(--space-gap)">
        <DayPanel one day={day} onChange={setDay} counts={counts} />
        <Panel title={t("form.title", { n: 1 })}><Now value={{ day, leave }}>{children}</Now></Panel>
      </div>
      <PricesNote />
    </Page>
  );
}

/** The form of the wish. Without `data` it is its placeholder. */
export function WishCopy({ data, wish, onAdd }: { data: Omit<OutputOf<typeof form>, "start">; wish: Wish; onAdd: Action<typeof add> }) {
  const { day, leave } = useContext(Now)!;
  return <CopyForm card={data} data={data} wish={wish} day={day} onAdd={onAdd} onAdded={leave} />;
}

/** An old address, or a wish that was already used. */
export function LostWish() {
  const t = useT("copies");
  return (
    <Empty className="min-h-[60vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><HeartOffIcon /></EmptyMedia>
        <EmptyTitle><h1>{t("wish.lost")}</h1></EmptyTitle>
        <EmptyDescription>{t("wish.lostText")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center">
        <AppLink href={WISHES} className={buttonVariants()}>{t("wish.toList")}</AppLink>
        <AppLink href="/cards/add" className={buttonVariants({ variant: "outline" })}>{t("title")}</AppLink>
      </EmptyContent>
    </Empty>
  );
}
