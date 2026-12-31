"use client";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { EstimateTag, LeftOut, PricesNote, TotalAmount } from "@/components/app/amount.tsx";
import { BackLink } from "@/components/app/back-link.tsx";
import { useDayOf } from "@/components/app/moment.tsx";
import { Page, PageHeader, Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import { CardsView } from "./cards-view.tsx";
import { CollectionsView } from "./collections-view.tsx";
import { MovementsView } from "./movements-view.tsx";
import { EraseButton, ExportMenu, ReactivateButton, type User, type UserActions } from "./user-actions.tsx";

const VIEWS = { cards: CardsView, collections: CollectionsView, movements: MovementsView };
type View = keyof typeof VIEWS;

/** What a closed account left, only to look at. The game chosen in the header changes nothing here. */
export function UserScreen({ user, onReactivate, onErase }: UserActions & { user: User }) {
  const { userId, name, registeredAt, deletedAt, copies, cards, collections, value } = user;
  const t = useT("deletedUsers");
  const { dayLong, integer } = useFormat();
  const dayOf = useDayOf();
  const asked = useSearchParams().get("view") ?? "";
  const view: View = Object.hasOwn(VIEWS, asked) ? (asked as View) : "cards";
  const Shown = VIEWS[view];
  return (
    <Page>
      <BackLink href="/deleted-users">{t("back")}</BackLink>
      <PageHeader title={<span className="wrap-anywhere">{name}</span>} description={t("dates", { opened: dayLong(dayOf(registeredAt)), closed: dayLong(dayOf(deletedAt)) })}>
        <ExportMenu userId={userId} noCards={copies === 0} />
        <ReactivateButton user={user} onReactivate={onReactivate} />
        <EraseButton user={user} onErase={onErase} />
      </PageHeader>
      <Panel>
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          <Fact name={t("total.value")} more={<LeftOut total={value} className="mt-0.5 block text-xs text-muted-foreground" />}>
            <span className="flex items-center gap-2"><TotalAmount total={value} />{value.priced > 0 && <EstimateTag className="font-normal" />}</span>
          </Fact>
          <Fact name={t("total.copies")}>{integer(copies)}</Fact>
          <Fact name={t("total.cards")}>{integer(cards)}</Fact>
          <Fact name={t("total.collections")}>{integer(collections)}</Fact>
        </dl>
      </Panel>
      <Segmented
        label={t("view.label")}
        value={view}
        options={(Object.keys(VIEWS) as View[]).map((value) => ({ value, label: t(`view.${value}`) }))}
        onChange={(next) => changeAddress({ view: next === "cards" ? null : next })}
        className="self-start"
      />
      <Shown user={user} />
      <PricesNote />
    </Page>
  );
}

const Fact = ({ name, more, children }: { name: string; more?: ReactNode; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{name}</dt>
    <dd className="mt-0.5 text-xl font-semibold tabular-nums">{children}</dd>
    {more && <dd>{more}</dd>}
  </div>
);
