"use client";
import { XIcon } from "lucide-react";
import { Price, useMoney } from "@/components/app/amount.tsx";
import { Bone, CardBone, WordBone, widthOf } from "@/components/app/bones.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { LangTag } from "@/components/cards/card-tile.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { Button } from "@/components/ui/button";
import type { InputOf, OutputOf } from "@/contracts/core.ts";
import { list, type leaveOut } from "@/contracts/trades.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useOpenPages } from "@/lib/address-choice.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { versionWords } from "@/lib/version-words.ts";

const ROW = "flex items-start gap-3 py-3 sm:items-center";
const COLUMNS = "grid min-w-0 flex-1 items-center gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_8rem]";

type Page = OutputOf<typeof list>;
type Duplicate = Page["items"][number];
type Leaves = { onLeaveOut: Action<typeof leaveOut> };

/** The copies to offer. `first` is the answer to `input`. */
export function DuplicateList({ input, first, onLeaveOut }: { input: InputOf<typeof list>; first: Page } & Leaves) {
  const t = useT("trades");
  const [open, more] = useOpenPages(first.pages);
  const area = useKeptFocus<HTMLDivElement>();
  const rows = ({ items }: Page) => items.map((one) => <DuplicateRow key={one.version.variantId} duplicate={one} onLeaveOut={onLeaveOut} />);
  return (
    <Panel title={t("list")} description={t("listHint")}>
      <div ref={area} tabIndex={-1} className="outline-none">
        <ul className="-my-3 divide-y">
          {rows(first)}
          <NextPages contract={list} input={input} open={open} bones={<Bones n={3} />}>{rows}</NextPages>
        </ul>
        <MorePages total={first.total} open={open} onMore={more} />
      </div>
    </Panel>
  );
}

function DuplicateRow({ duplicate: { printing, version, owned, free, offers, value }, onLeaveOut }: { duplicate: Duplicate } & Leaves) {
  const t = useT("trades");
  const words = useT("common");
  const language = useLanguage();
  const { integer } = useFormat();
  const { full } = useMoney();
  const send = useSender(onLeaveOut);
  const name = printing.name.text;
  const [leave, leaving] = useOnce(async () => {
    const answer = await send({ variantId: version.variantId });
    if (answer.ok) sayWithUndo(t("leftOut", { name }), answer.changeId!);
    else sayRefused(answer.error);
    return answer;
  }, useBlock());
  const copies = offers.reduce((n, offer) => n + offer.copies, 0);
  // The price is of the version, whatever the language and the condition.
  const { price } = offers[0]!;
  return (
    <li className={ROW}>
      <CardArt card={printing} size="small" className="w-12 shrink-0" />
      <div className={COLUMNS}>
        <div className="min-w-0">
          <CardLink card={printing} variantId={version.variantId} className="block truncate text-sm font-medium" />
          <CodeLine card={printing}><span>{versionWords(version, language)}</span></CodeLine>
        </div>
        <div className="min-w-0">
          <ul className="flex flex-wrap gap-1.5">
            {offers.map((offer) => (
              <li
                key={`${offer.lang} ${offer.condition}`}
                title={`${words(`language.${offer.lang}`)}, ${words(`condition.${offer.condition}`)}`}
                className="inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-xs tabular-nums"
              >
                <span className="font-semibold">{integer(offer.copies)} ×</span>
                <LangTag lang={offer.lang} />
                {offer.condition}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{t("owned", { n: integer(owned), free: integer(free) })}</p>
        </div>
        <div className="text-sm sm:text-right">
          <Price value={value} className="font-medium" />
          {price !== null && copies > 1 && <p className="text-xs text-muted-foreground tabular-nums">{t("each", { price: full(price) })}</p>}
        </div>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label={t("leaveOut", { name })} title={t("leaveOut", { name })} aria-disabled={leaving || undefined} onClick={() => void leave()}><XIcon /></Button>
    </li>
  );
}

const Bones = ({ n }: { n: number }) => Array.from({ length: n }, (_, i) => (
  <li key={i} aria-hidden className={ROW}>
    <CardBone className="w-12 shrink-0" />
    <div className={COLUMNS}>
      <div><Bone className="my-0.75 h-3.5" style={{ width: widthOf(i) }} /><Bone className="my-0.5 h-3 w-1/2" /></div>
      <div><Bone className="h-6 w-20" /><span className="mt-1 block text-xs"><WordBone chars={16} /></span></div>
      <span className="block text-sm sm:text-right"><WordBone chars={7} /></span>
    </div>
    <Bone className="size-7 shrink-0" />
  </li>
));

export function ListBones() {
  const t = useT("trades");
  return <Panel title={t("list")} description={t("listHint")}><ul className="-my-3 divide-y"><Bones n={8} /></ul></Panel>;
}
