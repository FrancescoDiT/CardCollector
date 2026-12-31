"use client";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Price, useMoney } from "@/components/app/amount.tsx";
import { Bone, CardBone, WordBone, widthOf } from "@/components/app/bones.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { InputOf, OutputOf } from "@/contracts/core.ts";
import { alerts } from "@/contracts/wishes.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useOpenPages } from "@/lib/address-choice.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { versionWords } from "@/lib/version-words.ts";
import { isOn, type Alert } from "./alert-state.ts";
import { AlertWindow } from "./alert-window.tsx";
import type { AlertDoors } from "./doors.ts";
import { useTypedText } from "./typed-price.tsx";

const ROW = "grid items-center gap-x-6 gap-y-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]";
const FACTS = "grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-[1fr_1fr_1.4fr]";

type Page = OutputOf<typeof alerts>;

/** The alerts, the reached ones first. `first` is the answer to `input`. */
export function AlertList({ input, first, doors }: { input: InputOf<typeof alerts>; first: Page; doors: AlertDoors }) {
  const t = useT("wishlist.alert");
  const [open, more] = useOpenPages(first.pages);
  const [editing, setEditing] = useState<{ open: boolean; printingId: string; variantId: string } | null>(null);
  const area = useKeptFocus<HTMLDivElement>();
  const rows = ({ items }: Page) => items.map((alert) => (
    <AlertRow key={alert.alertId} alert={alert} doors={doors} onEdit={() => setEditing({ open: true, printingId: alert.printing.printingId, variantId: alert.version.variantId })} />
  ));
  return (
    <Panel title={t("list")} description={<span className="block max-w-prose">{t("listHint")}</span>}>
      <div ref={area} tabIndex={-1} className="outline-none">
        <ul className="-my-4 divide-y">
          {rows(first)}
          <NextPages contract={alerts} input={input} open={open} bones={<AlertBones n={3} />}>{rows}</NextPages>
        </ul>
        <MorePages total={first.total} open={open} onMore={more} />
      </div>
      {editing && <AlertWindow {...editing} doors={doors} onOpenChange={(open) => setEditing({ ...editing, open })} />}
    </Panel>
  );
}

function AlertRow({ alert, doors, onEdit }: { alert: Alert; doors: AlertDoors; onEdit: () => void }) {
  const t = useT("wishlist.alert");
  const states = useT("wishlist.state");
  const language = useLanguage();
  const { printing, version, direction, threshold, state, price, alertId } = alert;
  const name = printing.name.text;
  const block = useBlock();
  const sendChange = useSender(doors.onChange);
  const sendRemove = useSender(doors.onRemove);
  const [turn, turning] = useOnce(async (active: boolean) => {
    const answer = await sendChange({ alertId, active });
    if (!answer.ok) sayRefused(answer.error);
    return answer;
  }, block);
  const [remove, removing] = useOnce(async () => {
    const answer = await sendRemove({ alertId });
    if (answer.ok) sayWithUndo(t("deleted", { name }), answer.changeId!);
    else sayRefused(answer.error);
    return answer;
  }, block);
  return (
    <li className={ROW}>
      <div className="flex min-w-0 items-center gap-3">
        <CardArt card={printing} size="small" className="w-12 shrink-0" />
        <div className="min-w-0">
          <CardLink card={printing} variantId={version.variantId} className="block truncate text-sm font-medium" />
          <CodeLine card={printing}><span>{versionWords(version, language)}</span></CodeLine>
        </div>
      </div>
      <dl className={FACTS}>
        <div>
          <dt className="text-xs text-muted-foreground">{t("rule")}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{t(direction === "below" ? "dropsTo" : "risesTo", { price: useTypedText(threshold) })}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("today")}</dt>
          <dd className="mt-0.5 font-medium"><Price value={price} /></dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt><Badge variant={state === "reached" ? "default" : "outline"} className={state === "reached" ? undefined : "text-muted-foreground"}>{states(state)}</Badge></dt>
          <dd className="mt-1 text-xs text-muted-foreground"><Gap alert={alert} /></dd>
        </div>
      </dl>
      <div className="flex items-center gap-1.5">
        {/* While it is on its way it shows where it goes. */}
        <Switch className="mr-2" checked={turning ? !isOn(state) : isOn(state)} aria-label={t("switchLabel", { name })} aria-disabled={turning || undefined} onCheckedChange={(next) => void turn(next)} />
        <Button variant="ghost" size="icon-sm" aria-label={t("editLabel", { name })} title={t("editLabel", { name })} onClick={onEdit}><PencilIcon /></Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("deleteLabel", { name })} title={t("deleteLabel", { name })} aria-disabled={removing || undefined} onClick={() => void remove()}><Trash2Icon /></Button>
      </div>
    </li>
  );
}

/** How far the price of today is from the alert, or when it got there. */
function Gap({ alert: { state, reached, direction, past, gap } }: { alert: Alert }) {
  const t = useT("wishlist.gap");
  const reachedOn = useT("wishlist.alert");
  const { share, dayOfMonth } = useFormat();
  const { full } = useMoney(reached?.price.currency);
  if (state === "reached" && reached) return reachedOn("reachedOn", { day: dayOfMonth(reached.on), price: full(reached.price.amount) });
  if (gap === null) return t("noPrice");
  if (past && gap === 0) return t("equal");
  const words = { share: share(Math.max(0.01, gap)) }; // never "0%" for a few cents
  return past ? t(direction, words) : t(direction === "above" ? "rise" : "fall", words);
}

const AlertBones = ({ n }: { n: number }) => Array.from({ length: n }, (_, i) => (
  <li key={i} aria-hidden className={ROW}>
    <div className="flex min-w-0 items-center gap-3">
      <CardBone className="w-12 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5"><Bone className="h-3.5" style={{ width: `calc(${widthOf(i)} * 0.7)` }} /><Bone className="h-3 w-1/3" /></div>
    </div>
    <div className={FACTS}>
      {[8, 6].map((chars) => (
        <div key={chars}><span className="block text-xs"><WordBone chars={11} /></span><span className="mt-0.5 block"><WordBone chars={chars} /></span></div>
      ))}
      <div className="col-span-2 sm:col-span-1"><Bone className="h-5 w-16 rounded-full" /><span className="mt-1 block text-xs"><WordBone chars={18} /></span></div>
    </div>
    <div className="flex h-7 items-center gap-1.5"><Bone className="mr-2 h-[1.15rem] w-8 rounded-full" /><Bone className="size-7" /><Bone className="size-7" /></div>
  </li>
));

export function AlertsBones() {
  const t = useT("wishlist.alert");
  return <Panel title={t("list")} description={<span className="block max-w-prose">{t("listHint")}</span>}><ul className="-my-4 divide-y"><AlertBones n={4} /></ul></Panel>;
}
