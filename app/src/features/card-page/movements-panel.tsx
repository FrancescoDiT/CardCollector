"use client";
import { Undo2Icon } from "lucide-react";
import { useState } from "react";
import { Amount } from "@/components/app/amount.tsx";
import { Bone } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Panel } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { movements } from "@/contracts/card-page.ts";
import type { cancelMovement } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { sentenceOf } from "@/i18n/errors.ts";
import { useFormat, useLanguage, useSentence, useT } from "@/i18n/use-t.ts";
import { useOnce, type Block } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { versionWords } from "@/lib/version-words.ts";
import { MoreButton } from "./more-button.tsx";
import { Lang } from "./row-parts.tsx";
import { useScreen } from "./screen.ts";

type Movement = OutputOf<typeof movements>["items"][number];
type About = { name: string; onCancel: Action<typeof cancelMovement> };
/** The refusals that the row itself explains. The shell or a message says the others. */
const IN_THE_ROW = ["copiesAssigned", "leftLater"];

/** Every movement of this card, also of the copies that are gone. */
export function MovementsPanel({ drawn, ...about }: About & { drawn: Drawn<typeof movements> }) {
  const t = useT("cardPage.movements");
  const { printingId } = useScreen();
  const live = useLive(movements, { printingId, page: 1 }, drawn);
  const area = useKeptFocus<HTMLDivElement>();
  const [open, setOpen] = useState(1);
  const { items, pages, total } = live.data ?? drawn.data;
  const shown = Math.min(open, pages);
  return (
    <Panel title={t("title")}>
      <div ref={area} tabIndex={-1} role="region" aria-label={t("title")} data-old={live.old || undefined} className="later outline-none">
        {live.error && <Failed code={live.error.code} again={live.again} />}
        {total === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : (
          <div className="-mx-2 max-h-96 overflow-y-auto">
            <Table>
              <Head />
              <TableBody>
                {items.map((one) => <Row key={one.movementId} movement={one} block={live} {...about} />)}
                {Array.from({ length: shown - 1 }, (_, i) => <OnePage key={i} page={i + 2} {...about} />)}
              </TableBody>
            </Table>
            <MoreButton total={total} shown={shown} onMore={() => setOpen(shown + 1)} />
          </div>
        )}
      </div>
    </Panel>
  );
}

function OnePage({ page, ...about }: About & { page: number }) {
  const { printingId } = useScreen();
  const live = useLive(movements, { printingId, page });
  if (live.error) return <TableRow><TableCell colSpan={6} className="whitespace-normal"><Failed code={live.error.code} again={live.again} /></TableCell></TableRow>;
  return live.data ? live.data.items.map((one) => <Row key={one.movementId} movement={one} block={live} {...about} />) : <RowBones />;
}

function Head() {
  const t = useT("cardPage.movements");
  const date = useT("common")("date");
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{date}</TableHead>
        <TableHead>{t("kind")}</TableHead>
        <TableHead className="max-sm:hidden">{t("copy")}</TableHead>
        <TableHead className="text-right">{t("copies")}</TableHead>
        <TableHead className="text-right max-sm:hidden">{t("price")}</TableHead>
        <TableHead><span className="sr-only">{t("cancel")}</span></TableHead>
      </TableRow>
    </TableHeader>
  );
}

const signed = (change: number) => `${change > 0 ? "+" : "−"}${Math.abs(change)}`;

function Row({ movement: { movementId, day, kind, change, copy, note, price }, name, onCancel, block }: About & { movement: Movement; block: Block }) {
  const t = useT("history");
  const kinds = useT("common.kind");
  const language = useLanguage();
  const sentence = useSentence();
  const { dayMedium } = useFormat();
  const send = useSender(onCancel);
  const [refused, setRefused] = useState<Parameters<typeof sentenceOf>[0] | null>(null);
  const what = `${signed(change)} ${name}`;
  const [cancel, off] = useOnce(async () => {
    setRefused(null);
    const answer = await send({ movementId });
    if (answer.ok) sayWithUndo(t("cancelled", { what }), answer.changeId!);
    else if (IN_THE_ROW.includes(answer.error.code)) setRefused(answer.error);
    else sayRefused(answer.error);
    return answer;
  }, block);
  const label = t("cancel", { what: `${what}, ${dayMedium(day)}` });
  const kindOfCopy = <><Lang of={copy.lang} /> {copy.condition}{copy.version && ` · ${versionWords(copy.version, language)}`}</>;
  const paid = price && (price.amount === null ? <span className="text-xs text-muted-foreground">{t("noRate")}</span> : <Amount value={price.amount} />);
  return (
    <>
      <TableRow>
        <TableCell className="tabular-nums">{dayMedium(day)}</TableCell>
        <TableCell>
          {kinds(kind)}
          <span className="block text-xs whitespace-normal text-muted-foreground sm:hidden">{kindOfCopy}</span>
          {note && <span className="block max-w-56 text-xs wrap-anywhere whitespace-normal text-muted-foreground">{note}</span>}
        </TableCell>
        <TableCell className="whitespace-normal text-muted-foreground max-sm:hidden">{kindOfCopy}</TableCell>
        <TableCell className="text-right font-medium tabular-nums">{signed(change)}<span className="block text-xs font-normal sm:hidden">{paid}</span></TableCell>
        <TableCell className="text-right tabular-nums max-sm:hidden">{paid}</TableCell>
        <TableCell className="w-9 py-1 text-right">
          <Button variant="ghost" size="icon-sm" aria-label={label} title={label} aria-disabled={off || undefined} onClick={() => void cancel()}><Undo2Icon /></Button>
        </TableCell>
      </TableRow>
      {refused && <TableRow><TableCell colSpan={6} className="whitespace-normal"><p role="alert" className="text-sm">{sentence(refused)}</p></TableCell></TableRow>}
    </>
  );
}

const RowBones = () => [0, 1].map((row) => (
  <TableRow key={row} aria-hidden className="hover:bg-transparent">
    <TableCell><Bone className="h-3.5 w-20" /></TableCell>
    <TableCell><Bone className="h-3.5 w-16" /><Bone className="mt-2 h-3 w-14 sm:hidden" /></TableCell>
    <TableCell className="max-sm:hidden"><Bone className="h-3.5 w-16" /></TableCell>
    <TableCell><Bone className="ml-auto h-3.5 w-5" /></TableCell>
    <TableCell className="max-sm:hidden"><Bone className="ml-auto h-3.5 w-12" /></TableCell>
    <TableCell className="w-9 py-1"><Bone className="ml-auto size-7" /></TableCell>
  </TableRow>
));

export function MovementsBones() {
  const t = useT("cardPage.movements");
  return <Panel title={t("title")}><div className="-mx-2"><Table><Head /><TableBody><RowBones /></TableBody></Table></div></Panel>;
}
