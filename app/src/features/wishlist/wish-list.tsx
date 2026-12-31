"use client";
import { useSearchParams } from "next/navigation";
import { EstimateTag, TotalAmount, useMoney } from "@/components/app/amount.tsx";
import { Bone, WordBone, WordsBone } from "@/components/app/bones.tsx";
import { FormField, PickOne } from "@/components/app/fields.tsx";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { ShowValues } from "@/components/app/show-values.tsx";
import { CardGrid } from "@/components/cards/card-grid.tsx";
import type { InputOf, OutputOf } from "@/contracts/core.ts";
import { list, WishOrder, type totals as totalsContract } from "@/contracts/wishes.ts";
import { useT } from "@/i18n/use-t.ts";
import { useAskedChoice, useOpenPages } from "@/lib/address-choice.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { orderIn, USUAL } from "./choices.ts";
import type { WishDoors } from "./doors.ts";
import { useWishes } from "./use-wishes.tsx";
import { WishBone, WishTile } from "./wish-tile.tsx";

type Page = OutputOf<typeof list>;
type Totals = OutputOf<typeof totalsContract>;

/** The wishes, with what they cost today. `first` is the answer to `input`. */
export function WishList({ input, first, totals, doors }: { input: InputOf<typeof list>; first: Page; totals: Totals; doors: WishDoors }) {
  const wishes = useWishes(doors);
  const [open, more] = useOpenPages(first.pages);
  const area = useKeptFocus<HTMLDivElement>();
  const tiles = ({ items }: Page) => items.map((wish) => <WishTile key={wish.wishId} wish={wish} wishes={wishes} onChange={doors.onChange} />);
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <TotalsPanel totals={totals} />
      <Panel>
        <div ref={area} tabIndex={-1} className="outline-none">
          <CardGrid>
            {tiles(first)}
            <NextPages contract={list} input={input} open={open} Row="div" bones={<Bones n={6} />}>{tiles}</NextPages>
          </CardGrid>
          <MorePages total={first.total} open={open} onMore={more} />
        </div>
      </Panel>
      {wishes.window}
    </div>
  );
}

const TOTALS = "flex flex-wrap gap-x-12 gap-y-4";
const HINT = "mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground";

function TotalsPanel({ totals: { all, within } }: { totals: Totals }) {
  const t = useT("wishlist.totals");
  const { hidden } = useMoney();
  return (
    <Panel>
      <div className="flex flex-wrap items-start gap-x-12 gap-y-4">
        <dl className={TOTALS}>
          {([["all", all], ["within", within]] as const).map(([name, total]) => (
            <div key={name}>
              <dt className="text-xs text-muted-foreground">{t(name)}</dt>
              <dd className="mt-0.5"><TotalAmount total={total} className="text-2xl font-semibold" /></dd>
              <dd className="text-xs text-muted-foreground">{t("wishes", { n: total.priced + total.unpriced })}</dd>
            </div>
          ))}
        </dl>
        <OrderPicker />
      </div>
      <p className={HINT}>
        {all.priced > 0 && <EstimateTag />}
        <span>{t("hint")}</span>
        {all.unpriced > 0 && <span>{t("unpriced", { n: all.unpriced })}</span>}
      </p>
      {hidden && <ShowValues text={t("hidden")} className="mt-4" />}
    </Panel>
  );
}

function OrderPicker() {
  const t = useT("wishlist.order");
  const [order, choose] = useAskedChoice("sort", orderIn(useSearchParams().get("sort")), USUAL);
  return (
    <FormField id="wish-order" label={t("label")} className="w-48 lg:ml-auto">
      <PickOne id="wish-order" value={order} onChange={choose} options={WishOrder.options.map((value) => ({ value, label: t(value) }))} />
    </FormField>
  );
}

const Bones = ({ n }: { n: number }) => Array.from({ length: n }, (_, i) => <WishBone key={i} i={i} />);

/** The two panels before the first answer. */
export function WishesBones() {
  const t = useT("wishlist.totals");
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Panel>
        <div className="flex flex-wrap items-start gap-x-12 gap-y-4">
          <div className={TOTALS}>
            {(["all", "within"] as const).map((name) => (
              <div key={name}>
                <p className="text-xs text-muted-foreground">{t(name)}</p>
                <p className="mt-0.5 text-2xl"><WordBone chars={7} /></p>
                <p className="text-xs"><WordBone chars={8} /></p>
              </div>
            ))}
          </div>
          <OrderPicker />
        </div>
        <p className={HINT}><Bone className="h-5 w-16 rounded-full" /><span><WordsBone text={t("hint")} /></span></p>
      </Panel>
      <Panel><CardGrid><Bones n={10} /></CardGrid></Panel>
    </div>
  );
}
