"use client";
import { CircleCheckIcon, PencilIcon, Undo2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EstimateTag, LeftOut, TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Panel } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Writing } from "@/contracts/core.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { UNSURE, useSender, type Answer } from "@/lib/calls.ts";
import { reread } from "@/lib/reread.ts";
import { cn } from "@/lib/utils.ts";
import { useImport } from "./context.ts";
import type { Draft } from "./keeper.ts";
import { RowsList, type DrawnRows } from "./rows-list.tsx";

/** The summary after the yes, and the rows that stayed out. */
export function DonePanels({ draftId, done, drawn }: { draftId: string; done: NonNullable<Draft["done"]>; drawn?: DrawnRows }) {
  const t = useT("importFile");
  const sentence = useSentence();
  const router = useRouter();
  const block = useBlock();
  const { actions, correct, saidRef } = useImport();
  const [refused, setRefused] = useState<Parameters<typeof sentence>[0] | null>(null);
  const [cancel, openLeftOut, discard] = [useSender(actions.onCancel), useSender(actions.onOpenLeftOut), useSender(actions.onDiscard)];
  /** The page after these three is another one. When nobody knows whether it was done, only a new page tells. */
  const checked = <Op extends Writing>(answer: Answer<Op>) => {
    if (!answer.ok) {
      if (UNSURE.includes(answer.error.code)) void reread(router);
      sayRefused(answer.error);
    }
    return answer;
  };
  const [undo, undoing] = useOnce(async () => {
    setRefused(null);
    const answer = await cancel({ importId: done.importId });
    if (!answer.ok && answer.error.code === "importInUse") setRefused(answer.error);
    else checked(answer);
    if (answer.ok) {
      toast.dismiss(saidRef.current);
      sayWithUndo(t("done.undone"), answer.changeId!);
    }
    return answer;
  }, block);
  const [fix, fixing] = useOnce(async () => {
    const answer = checked(await openLeftOut({ draftId }));
    if (answer.ok) correct();
    return answer;
  }, block);
  const [again, leaving] = useOnce(async () => checked(await discard({ draftId })), block);
  const { rows, copies, chosen, leftOut, value } = done;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Panel
        title={<span className="flex items-center gap-2"><CircleCheckIcon aria-hidden className="size-4 text-positive" />{t("done.title")}</span>}
        action={<Button variant="outline" aria-disabled={undoing || undefined} onClick={() => void undo()}><Undo2Icon />{t("done.undo")}</Button>}
      >
        <p className="text-lg font-semibold">{t("done.text", { rows, copies })}.</p>
        {(chosen > 0 || leftOut > 0) && <p className="mt-1 text-sm">{[chosen > 0 && t("done.chosen", { n: chosen }), leftOut > 0 && t("done.leftOut", { n: leftOut })].filter(Boolean).join(" ")}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("done.value")}</span>
          <TotalAmount total={value} className="font-semibold" />
          {value.priced > 0 && <EstimateTag />}
        </p>
        {value.priced > 0 && <LeftOut total={value} className="mt-1 block text-xs text-muted-foreground" />}
        {refused && <p role="alert" className="mt-3 rounded-lg bg-muted p-3 text-sm">{sentence(refused)}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <AppLink href="/cards" className={cn(buttonVariants())}>{t("done.cards")}</AppLink>
          <AppLink href="/history" className={cn(buttonVariants({ variant: "outline" }))}>{t("done.history")}</AppLink>
          <Button variant="outline" aria-disabled={leaving || undefined} onClick={() => void again()}>{t("done.again")}</Button>
        </div>
      </Panel>
      {leftOut > 0 && (
        <Panel
          title={t("left.title")}
          description={t("left.hint")}
          action={<Button variant="outline" aria-disabled={fixing || undefined} onClick={() => void fix()}><PencilIcon />{t("left.fix")}</Button>}
        >
          <RowsList question={{ draftId, show: "leftOut" }} drawn={drawn} />
        </Panel>
      )}
    </div>
  );
}
