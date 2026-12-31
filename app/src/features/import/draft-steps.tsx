"use client";
import { useLayoutEffect } from "react";
import { ColumnsPanel } from "./columns-panel.tsx";
import { useImport } from "./context.ts";
import { DonePanels } from "./done-panels.tsx";
import type { Draft } from "./keeper.ts";
import type { DrawnRows } from "./rows-list.tsx";
import { RowsPanel } from "./rows-panel.tsx";

/** What comes after the file: its columns and its rows, or the summary of what was imported. */
export function DraftSteps({ draft, rows }: { draft: Draft | null; rows?: DrawnRows }) {
  const { keeper, seen } = useImport();
  useLayoutEffect(() => keeper.show(draft), [keeper, draft]);
  if (!draft) return null;
  if (draft.done) return <DonePanels draftId={draft.draftId} done={draft.done} drawn={rows} />;
  const counts = draft.counts && (seen.counts ?? draft.counts);
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <ColumnsPanel draft={draft} wish={seen.wish} old={!seen.fresh && seen.wish === null} onChange={keeper.setColumns} />
      {counts && <RowsPanel draft={draft} counts={counts} drawn={rows} />}
    </div>
  );
}
