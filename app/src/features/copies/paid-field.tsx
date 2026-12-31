"use client";
import { EyeIcon } from "lucide-react";
import type { z } from "zod";
import { useMoney } from "@/components/app/amount.tsx";
import { FormField, MoneyInput } from "@/components/app/fields.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { useSave } from "@/components/app/use-save.ts";
import { Button } from "@/components/ui/button";
import type { Currency } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { amountText } from "@/lib/typed-money.ts";

/** What is in the field, with its currency: the one of a wish can be another one than the currency of the person. */
export type Paid = { text: string; currency: z.output<typeof Currency> };

/**
 * The price paid for one copy. The price of the day is only offered, and never written by itself. `offered.day` is null for the price of today, otherwise the day
 * of that price, which can be some days before the chosen one. `covered` is for a price that comes from a wish: in the field it could be read while the values are hidden.
 */
export function PaidField({ id, n, paid, onChange, wrong, limit, covered, offered, day }: {
  id: string;
  n: number;
  paid: Paid;
  onChange: (paid: Paid) => void;
  wrong: boolean;
  limit: string | null;
  covered: boolean;
  offered: { price: string; day: string | null } | null;
  day: string | null;
}) {
  const t = useT("copies.form");
  const show = useT("common.values")("show");
  const language = useLanguage();
  const { dayMedium } = useFormat();
  const { hidden, full } = useMoney();
  const { settings: { currency } } = useFrame();
  const save = useSave();
  const words = ({ price, day: of }: NonNullable<typeof offered>) =>
    of === null ? t("useToday", { price: full(price) }) : of === day ? t("useThatDay", { price: full(price) }) : t("useOf", { price: full(price), date: dayMedium(of) });
  return (
    <FormField
      id={id}
      label={t("paid", { n })}
      hint={limit && !hidden ? t("limit", { price: full(limit) }) : t("optional")}
      error={wrong ? t("notAnAmount", { example: amountText("3.50", language) }) : null}
    >
      {covered ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <p>{t("paidHidden")}</p>
          <Button id={id} type="button" variant="outline" size="sm" onClick={() => void save({ hideValues: false })}><EyeIcon />{show}</Button>
        </div>
      ) : (
        // A field that was emptied starts again from the currency of the person.
        <MoneyInput id={id} value={paid.text} currency={paid.currency} wrong={wrong} onChange={(text) => onChange({ text, currency: text.trim() ? paid.currency : currency })} />
      )}
      {offered && !hidden && (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="h-auto min-h-6 max-w-full py-0.5 text-left whitespace-normal"
          onClick={() => onChange({ text: amountText(offered.price, language), currency })}
        >
          {words(offered)}
        </Button>
      )}
    </FormField>
  );
}
