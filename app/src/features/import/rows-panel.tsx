"use client";
import { CheckIcon, InfoIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { sayRefused } from "@/components/app/messages.ts";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import { useOnce } from "@/lib/block.tsx";
import { useImport } from "./context.ts";
import type { Draft } from "./keeper.ts";
import { RowsList, type DrawnRows } from "./rows-list.tsx";
import { showIn, SHOWS } from "./show.ts";

/** The preview, with the yes. Nothing of it is in the binder before. */
export function RowsPanel({ draft: { draftId }, counts, drawn }: { draft: Draft; counts: NonNullable<Draft["counts"]>; drawn?: DrawnRows }) {
  const t = useT("importFile");
  const { integer } = useFormat();
  const { keeper, seen: { rows, fresh, settled }, saidRef } = useImport();
  const show = showIn(useSearchParams().get("show"));
  const { ready, copies, alreadyThere } = counts;
  const out = counts.rows - ready;
  const [bringIn, sending] = useOnce(async () => {
    const answer = await keeper.bringIn();
    if (!answer) return;
    if (!answer.ok) return sayRefused(answer.error);
    saidRef.current = sayWithUndo(t("done.text", answer.data), answer.changeId!);
    changeAddress({ show: null, page: null });
    scrollTo({ top: 0 });
  });
  if (counts.rows === 0) return <Panel title={t("rows.title")}><p className="text-sm text-muted-foreground">{t("rows.none")}</p></Panel>;
  const off = sending || !settled || ready === 0;
  const countOf = { all: counts.rows, ready, choose: counts.choose, missing: counts.missing, bad: counts.bad };
  return (
    <Panel
      title={t("rows.title")}
      description={
        <span role="status" data-old={!fresh || undefined} className="later block">
          {ready > 0 ? t("rows.ready", { n: ready, copies }) : t("rows.nothing")}{out > 0 && ` ${t("rows.out", { n: out })}`}
        </span>
      }
      action={<Button aria-disabled={off || undefined} onClick={() => { if (!off) void bringIn(); }}><CheckIcon />{t("rows.submit", { n: ready })}</Button>}
    >
      {alreadyThere * 2 > ready && (
        <p className="mb-4 flex items-start gap-2 rounded-lg bg-muted p-3 text-sm"><InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{t("rows.already", { n: alreadyThere })}</p>
      )}
      <Segmented
        wrap
        label={t("rows.filter")}
        value={show}
        onChange={(next) => changeAddress({ show: next === "all" ? null : next, page: null })}
        className="mb-3"
        options={SHOWS.filter((one) => one === "all" || one === show || countOf[one] > 0).map((value) => (
          { value, label: <>{t(`show.${value}`)} <span className="font-normal tabular-nums opacity-70">{integer(countOf[value])}</span></> }
        ))}
      />
      <RowsList question={{ draftId, show }} drawn={drawn} chosen={rows} old={!fresh} onChoose={keeper.choose} />
    </Panel>
  );
}
