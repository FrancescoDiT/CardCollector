"use client";
import {
  ArrowLeftRightIcon, BanknoteIcon, CircleOffIcon, GiftIcon, PackageOpenIcon, PencilIcon, ShoppingCartIcon, Undo2Icon, type LucideIcon,
} from "lucide-react";
import { use, useState, type ReactNode } from "react";
import type { z } from "zod";
import { Amount, useMoney } from "@/components/app/amount.tsx";
import { Bone, CardBone, widthOf, WordBone } from "@/components/app/bones.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { CopyLine } from "@/components/cards/code-line.tsx";
import { Button } from "@/components/ui/button";
import type { Movement } from "@/contracts/copies.ts";
import type { MovementKind } from "@/contracts/values.ts";
import { sentenceOf } from "@/i18n/errors.ts";
import { useFormat, useSentence, useT } from "@/i18n/use-t.ts";
import { useOnce, type Block } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { Around } from "./history-screen.tsx";

const KIND_ICONS: Record<z.output<typeof MovementKind>, LucideIcon> = {
  purchase: ShoppingCartIcon,
  pack: PackageOpenIcon,
  trade: ArrowLeftRightIcon,
  gift: GiftIcon,
  sale: BanknoteIcon,
  loss: CircleOffIcon,
  correction: PencilIcon,
};
const COLUMNS = "grid grid-cols-[2.25rem_minmax(0,1fr)_auto_auto] items-center gap-x-3 md:grid-cols-[2.25rem_minmax(0,1fr)_9rem_4rem_8rem_auto]";

/** Says a refusal in the row. `signedOut` and `oldPage` are said by the shell, and what is no longer there takes its row away, so its sentence is a message. */
export function useRefusal() {
  const [refused, setRefused] = useState<Parameters<typeof sentenceOf>[0] | null>(null);
  const refuse = (error: Parameters<typeof sentenceOf>[0]) => {
    if (error.code === "notFound") sayRefused(error);
    else if (error.code !== "signedOut" && error.code !== "oldPage") setRefused(error);
  };
  return { refused, refuse, forget: () => setRefused(null) };
}

export function RefusedNote({ error, children }: { error: Parameters<typeof sentenceOf>[0]; children?: ReactNode }) {
  const sentence = useSentence();
  return <p role="alert" className="mt-2 rounded-lg bg-muted p-3 text-sm">{sentence(error)}{children}</p>;
}

function Kind({ kind, className }: { kind: z.output<typeof MovementKind>; className?: string }) {
  const t = useT("common.kind");
  const Icon = KIND_ICONS[kind];
  return <span className={cn("inline-flex items-center gap-1.5 text-muted-foreground", className)}><Icon aria-hidden className="size-3.5 shrink-0" />{t(kind)}</span>;
}

/** One movement, with its cancel. `block` is the list where it is, `done` moves the keyboard when the row goes away, `withDay` shows its day in a file with more than one. */
export function MovementRow({ movement, block, done, withDay = false }: { movement: z.output<typeof Movement>; block: Block; done: () => void; withDay?: boolean }) {
  const t = useT("history");
  const { onCancel } = use(Around)!;
  const { dayMedium, integer } = useFormat();
  const { full } = useMoney();
  const send = useSender(onCancel);
  const { refused, refuse, forget } = useRefusal();
  const { movementId, day, kind, change, copy, note, price } = movement;
  const what = `${signed(change)} ${copy.printing.name.text}`;
  const [cancel, off] = useOnce(async () => {
    forget();
    const answer = await send({ movementId });
    if (answer.ok) {
      sayWithUndo(t("cancelled", { what }), answer.changeId!);
      done();
    } else refuse(answer.error);
    return answer;
  }, block);
  const label = t("cancel", { what });
  return (
    <li className="py-2.5">
      <div className={COLUMNS}>
        <CardArt card={copy.printing} size="small" />
        <div className="min-w-0">
          <CardLink card={copy.printing} className="block truncate text-sm font-medium" />
          <CopyLine copy={copy}>{withDay && <span className="text-foreground">{dayMedium(day)}</span>}</CopyLine>
          {note && <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{note}</p>}
          <Kind kind={kind} className="text-xs md:hidden" />
        </div>
        <Kind kind={kind} className="text-sm max-md:hidden" />
        <div className="text-right md:contents">
          <p className="text-sm font-semibold tabular-nums md:text-right">{change > 0 ? "+" : "−"}{integer(Math.abs(change))}</p>
          <div className="text-sm md:text-right">
            {price?.total ? <Amount value={price.total} /> : kind === "purchase" && <p className="text-xs text-muted-foreground">{t(price ? "noRate" : "noAmount")}</p>}
            {price?.total && price.amount !== null && change > 1 && <p className="text-xs text-muted-foreground">{t("each", { price: full(price.amount) })}</p>}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label} aria-disabled={off || undefined} onClick={() => void cancel()}><Undo2Icon /></Button>
      </div>
      {refused && (
        <RefusedNote error={refused}>
          {(refused.code === "copiesAssigned" || refused.code === "leftLater") && (
            <>{" "}<CardLink card={copy.printing} className="font-medium underline underline-offset-3">{t("openCard")}</CardLink></>
          )}
        </RefusedNote>
      )}
    </li>
  );
}

const signed = (change: number) => `${change > 0 ? "+" : "−"}${Math.abs(change)}`;

/** Rows still on their way: card, kind, copies, amount and button. */
export function MovementBones({ rows }: { rows: number }) {
  return (
    <div aria-hidden className="divide-y">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={cn("py-2.5", COLUMNS)}>
          <CardBone />
          <div className="flex min-w-0 flex-col gap-1.5"><Bone className="h-3.5" style={{ width: `calc(${widthOf(i)} * 0.6)` }} /><Bone className="h-3 w-28 max-w-full" /></div>
          <span className="text-sm max-md:hidden"><WordBone chars={9} /></span>
          <span className="text-right text-sm"><WordBone chars={3} /></span>
          <span className="text-right text-sm max-md:hidden"><WordBone chars={6} /></span>
          <Bone className="size-7" />
        </div>
      ))}
    </div>
  );
}
