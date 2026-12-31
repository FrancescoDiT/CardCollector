"use client";
import { Undo2Icon } from "lucide-react";
import { useState } from "react";
import { Name } from "@/components/app/name.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { Button } from "@/components/ui/button";
import type { InputOf, OutputOf } from "@/contracts/core.ts";
import { leftOut, type putBack } from "@/contracts/trades.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { versionWords } from "@/lib/version-words.ts";

type Page = OutputOf<typeof leftOut>;
type Puts = { onPutBack: Action<typeof putBack> };

/** The versions that the person does not want to trade, to put them back. `first` is the answer to `input`. */
export function LeftOutList({ input, first, onPutBack }: { input: InputOf<typeof leftOut>; first: Page } & Puts) {
  const t = useT("trades");
  const [open, setOpen] = useState(1);
  const area = useKeptFocus<HTMLDivElement>();
  const rows = ({ items }: Page) => items.map((one) => <LeftOutRow key={one.version.variantId} one={one} onPutBack={onPutBack} />);
  return (
    <Panel title={t("out")} description={t("outHint")}>
      <div ref={area} tabIndex={-1} className="outline-none">
        <ul className="-my-2 divide-y">
          {rows(first)}
          <NextPages contract={leftOut} input={input} open={Math.min(open, first.pages)} bones={null}>{rows}</NextPages>
        </ul>
        <MorePages total={first.total} open={open} onMore={() => setOpen(open + 1)} />
      </div>
    </Panel>
  );
}

function LeftOutRow({ one: { printing, version }, onPutBack }: { one: Page["items"][number] } & Puts) {
  const t = useT("trades");
  const language = useLanguage();
  const send = useSender(onPutBack);
  const name = printing.name.text;
  const [put, putting] = useOnce(async () => {
    const answer = await send({ variantId: version.variantId });
    if (!answer.ok) sayRefused(answer.error);
    else if (answer.changeId) sayWithUndo(t("backAgain", { name }), answer.changeId);
    return answer;
  }, useBlock());
  return (
    <li className="flex items-center gap-3 py-2">
      <CardArt card={printing} size="small" className="w-7 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-sm">
        <span className="max-w-full truncate"><Name of={printing.name} /></span>
        <CodeLine card={printing}><span>{versionWords(version, language)}</span></CodeLine>
      </div>
      <Button variant="outline" size="sm" aria-label={t("putBackLabel", { name })} aria-disabled={putting || undefined} onClick={() => void put()}><Undo2Icon />{t("putBack")}</Button>
    </li>
  );
}
