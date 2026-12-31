"use client";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useMoney } from "@/components/app/amount.tsx";
import { FormField, MoneyInput } from "@/components/app/fields.tsx";
import { Form, Refused, SendButton } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Segmented } from "@/components/app/segmented.tsx";
import { ShowValues } from "@/components/app/show-values.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { OutputOf } from "@/contracts/core.ts";
import type { alertForm } from "@/contracts/wishes.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { amountText, isPast, moneyFrom, tenPercent, typedAgain, typedFrom } from "@/lib/typed-money.ts";
import { isOn } from "./alert-state.ts";
import type { AlertDoors } from "./doors.ts";
import { isLimit, sameMoney } from "./limits.ts";

type OneVersion = OutputOf<typeof alertForm>["versions"][number];

/** The alert of one version, new or saved. `priceId` is for the field of the amount, and `again` reads the versions once more. A `key` for each version and alert. */
export function AlertForm({ version: { variantId, price, alert }, name, priceId, doors, again, onAnother, onDone }: {
  version: OneVersion;
  name: string;
  priceId: string;
  doors: AlertDoors;
  again: () => void;
  /** Goes back to the search, when the card was chosen there. */
  onAnother?: () => void;
  onDone: () => void;
}) {
  const t = useT("wishlist.alert");
  const wrongText = useT("wishlist.limit");
  const words = useT("common.action");
  const switchId = useId();
  const language = useLanguage();
  const { hidden } = useMoney();
  const { settings: { currency } } = useFrame();
  const create = useSender(doors.onCreate);
  const change = useSender(doors.onChange);
  const removeAlert = useSender(doors.onRemove);
  const [direction, setDirection] = useState(alert?.direction ?? "below");
  const [field, setField] = useState(() => typedFrom(alert?.threshold.typed ?? null, currency, language));
  const [active, setActive] = useState(alert === null || isOn(alert.state));
  const [tried, setTried] = useState(false);

  const threshold = moneyFrom(field);
  const wrong = tried && (threshold === null || !isLimit(threshold));
  const touched = alert !== null && threshold !== null && !sameMoney(threshold, alert.threshold.typed);
  // The browser converts no amount. The saved one comes converted, and a new one can be compared only in the currency of the price.
  const comparable = alert && !touched ? alert.threshold.amount : threshold?.currency === currency ? threshold.amount : null;
  const past = active && price !== null && threshold !== null && comparable !== null && isPast(price, direction, comparable);
  // Another price is worth waiting for, also after the first one was reached.
  const choose = (side: typeof direction, next = field) => {
    setDirection(side);
    setField(next);
    setActive(true);
  };

  const [remove, removing] = useOnce(async () => {
    const answer = await removeAlert({ alertId: alert!.alertId });
    if (answer.ok) {
      sayWithUndo(t("deleted", { name }), answer.changeId!);
      onDone();
    } else sayRefused(answer.error);
    return answer;
  });
  const save = async () => {
    setTried(true);
    if (threshold === null || !isLimit(threshold)) return;
    if (alert) {
      const answer = await change({ alertId: alert.alertId, active, ...(direction !== alert.direction && { direction }), ...(touched && { threshold }) });
      if (answer.ok) {
        toast(t("saved", { name }));
        onDone();
      }
      return answer;
    }
    const answer = await create({ variantId, direction, threshold });
    if (answer.ok) {
      toast(t("created", { name }), { description: t("createdText") });
      onDone();
    } else if (answer.error.code === "alertExists") {
      sayRefused(answer.error); // made in another window: this one shows it now
      again();
      return;
    }
    return answer;
  };

  const locked = price === null || hidden;
  return (
    <Form onSend={save} className="gap-5">
      {price === null ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("noPrice")}</p> : hidden ? (
        <ShowValues text={t("hidden")} className="rounded-lg border border-dashed p-4" />
      ) : (
        <>
          <FormField label={t("when")}>
            <Segmented label={t("when")} value={direction} onChange={(side) => choose(side)} options={[{ value: "below", label: t("below") }, { value: "above", label: t("above") }]} />
          </FormField>
          <FormField id={priceId} label={t("threshold")} error={wrong ? wrongText("wrong", { example: amountText("12.50", language) }) : null} hint={past && <span role="status">{t("past")}</span>}>
            <MoneyInput id={priceId} value={field.text} currency={field.currency} wrong={wrong} onChange={(text) => choose(direction, typedAgain(field, text, currency))} />
            <div className="flex flex-wrap gap-2">
              {(["below", "above"] as const).map((side) => (
                <Button key={side} variant="outline" size="xs" onClick={() => choose(side, typedFrom({ amount: tenPercent(price, side), currency }, currency, language))}>{t(`${side}Today`)}</Button>
              ))}
            </div>
          </FormField>
          {alert && <label id={switchId} className="flex items-center gap-3 self-start text-sm"><Switch aria-labelledby={switchId} checked={active} onCheckedChange={setActive} />{t("on")}</label>}
        </>
      )}
      <Refused />
      <DialogFooter>
        {alert && <Button variant="destructive" className="sm:mr-auto" aria-disabled={removing || undefined} onClick={() => void remove()}>{t("delete")}</Button>}
        {!alert && onAnother && <Button variant="ghost" className="sm:mr-auto" onClick={onAnother}>{t("another")}</Button>}
        <DialogClose render={<Button variant="outline" />}>{words(locked ? "close" : "cancel")}</DialogClose>
        {!locked && <SendButton>{alert ? words("save") : t("create")}</SendButton>}
      </DialogFooter>
    </Form>
  );
}
