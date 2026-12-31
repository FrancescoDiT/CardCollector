"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { EstimateTag, LeftOut, TotalAmount } from "@/components/app/amount.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { Meter } from "@/components/charts/bars.tsx";
import type { Progress } from "@/contracts/cards-in-common.ts";
import type { Total } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { isComplete, shareOf } from "./share.ts";

/** What a place is: a number, a card where one card can have several codes, or every version on its own. */
export type Counted = "number" | "card" | "version";
type Sum = z.output<typeof Total>;

const STATS = "grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]";
const FIRST = "sm:col-span-2 lg:col-span-1";

/** How much of a set is owned, what the copies are worth and what the missing cards cost. It does not ask where the numbers come from, so an expansion and a custom set share it. `complete` is what it says when nothing is missing, when it is not of an expansion. */
export function CompletionStats({ progress, value, cost, counted, color, complete }: { progress: z.output<typeof Progress>; value: Sum; cost: Sum; counted: Counted; color: string; complete?: string }) {
  const t = useT("sets.completion");
  const words = useT("common");
  const { integer, share } = useFormat();
  const ratio = shareOf(progress);
  const missing = cost.priced + cost.unpriced;
  return (
    <div className={STATS}>
      <div className={FIRST}>
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-4xl font-semibold tracking-tight">{share(ratio)}</span>
          <span className="collector-line text-xs">{t(counted, { have: integer(progress.have), places: progress.places })}</span>
        </p>
        <Meter ratio={ratio} color={color} label={t("title")} className="mt-3 h-2" />
      </div>
      <Stat label={t("value")} tag={value.priced + cost.priced > 0 && <EstimateTag />} hints={[words("copies", { n: value.priced + value.unpriced }), value.priced > 0 && <LeftOut total={value} />]}>
        <TotalAmount total={value} />
      </Stat>
      {missing === 0 ? (
        <Stat label={t("cost")} hints={[complete ?? t(isComplete(progress) ? "complete" : "completeSoFar")]}><span className="text-lg">{t("nothing")}</span></Stat>
      ) : (
        <Stat label={t("cost")} hints={[t(`costOf.${counted}`, { n: missing }), cost.priced > 0 && cost.unpriced > 0 && t("unpriced", { n: integer(cost.unpriced) })]}>
          <TotalAmount total={cost} />
        </Stat>
      )}
    </div>
  );
}

function Stat({ label, tag, hints, children }: { label: string; tag?: ReactNode; hints: readonly ReactNode[]; children: ReactNode }) {
  return (
    <dl className="lg:border-l lg:pl-6">
      <dt className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">{label}{tag}</dt>
      <dd className="mt-0.5 text-2xl font-semibold">{children}</dd>
      {hints.map((hint, i) => hint && <dd key={i} className="text-xs text-muted-foreground">{hint}</dd>)}
    </dl>
  );
}

export function CompletionStatsBones() {
  const t = useT("sets.completion");
  return (
    <div aria-hidden className={STATS}>
      <div className={FIRST}>
        <p className="flex items-baseline justify-between gap-3"><span className="text-4xl"><WordBone chars={3} /></span><span className="text-xs"><WordBone chars={14} /></span></p>
        <Bone className="mt-3 h-2 rounded-full" />
      </div>
      {(["value", "cost"] as const).map((name) => <Stat key={name} label={t(name)} hints={[<WordBone key="hint" chars={18} />]}><WordBone chars={7} /></Stat>)}
    </div>
  );
}
