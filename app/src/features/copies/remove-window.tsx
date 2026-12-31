"use client";
import { useId, useState } from "react";
import type { z } from "zod";
import { WordsBone } from "@/components/app/bones.tsx";
import { FormField, Stepper } from "@/components/app/fields.tsx";
import { Form } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed } from "@/components/app/later.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Window, WindowFoot } from "@/components/app/window.tsx";
import { DialogDescription } from "@/components/ui/dialog";
import { available, DepartureKind, type Copy, type remove } from "@/contracts/copies.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { DayField } from "./day-field.tsx";
import { dayProblem, isPast, type ChosenDay } from "./days.ts";

type Doors = { copy: Pick<z.output<typeof Copy>, "holdingId" | "printing">; onRemove: Action<typeof remove> };

/** Takes copies of one kind away, with a reason and a day. Only the free ones can go: `<RemoveWindow copy={copy} open={open} onOpenChange={setOpen} onRemove={removeCopies} />`. */
export function RemoveWindow({ open, onOpenChange, copy, onRemove }: Doors & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT("copies.remove");
  return (
    <Window open={open} onOpenChange={onOpenChange} title={t("title")} className="sm:max-w-md">
      <RemoveForm copy={copy} onRemove={onRemove} onRemoved={() => onOpenChange(false)} />
    </Window>
  );
}

function RemoveForm({ copy: { holdingId, printing }, onRemove, onRemoved }: Doors & { onRemoved: () => void }) {
  const t = useT("copies.remove");
  const words = useT("common.kind");
  const id = useId();
  const { today } = useFrame();
  const { dayLong } = useFormat();
  const send = useSender(onRemove);
  const [day, setDay] = useState<ChosenDay>(null);
  const [wanted, setWanted] = useState(1);
  const [kind, setKind] = useState<z.output<typeof DepartureKind>>("sale");
  const problem = dayProblem(day, today);
  const past = isPast(day, today) ? day : null;
  const { data, old, error, again } = useLive(available, { holdingId, day: past });
  const most = data?.available ?? 1;
  const quantity = Math.min(wanted, Math.max(1, most));
  const off = !data || old || problem !== null || most === 0 || quantity < 1;
  const submit = async () => {
    if (off) return;
    const answer = await send({ holdingId, quantity, kind, day: past });
    if (answer.ok) {
      sayWithUndo(t("done", { n: quantity, name: printing.name.text }), answer.changeId!);
      onRemoved();
    }
    return answer;
  };
  if (error && !data) return <Failed code={error.code} again={again} />;
  return (
    <Form onSend={submit} className="gap-5">
      <DialogDescription className="-mt-3">{data ? t("text", { n: data.free }) : <WordsBone text={t("text", { n: 2 })} />}</DialogDescription>
      <div>
        <FormField label={t("day")}><DayField label={t("day")} day={day} onChange={setDay} /></FormField>
        {data && !old && past !== null && most < data.free && <p role="status" className="mt-2 rounded-lg bg-muted p-3 text-sm">{t("limit", { n: most, date: dayLong(past) })}</p>}
      </div>
      <FormField id={`${id}-quantity`} label={t("quantity")}>
        <Stepper id={`${id}-quantity`} max={Math.max(1, most)} value={quantity} onChange={setWanted} labels={{ less: t("less"), more: t("more") }} />
      </FormField>
      <FormField label={t("kind")}>
        <Segmented wrap label={t("kind")} value={kind} onChange={setKind} options={DepartureKind.options.map((value) => ({ value, label: words(value) }))} />
      </FormField>
      <WindowFoot send={t("submit", { n: quantity })} off={off} />
    </Form>
  );
}
