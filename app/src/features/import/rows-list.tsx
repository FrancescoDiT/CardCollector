"use client";
import type { ReactNode } from "react";
import { Failed } from "@/components/app/later.tsx";
import { MorePages } from "@/components/app/next-pages.tsx";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import type { OutputOf } from "@/contracts/core.ts";
import { rows as rowsOfDraft } from "@/contracts/imports.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOpenPages } from "@/lib/address-choice.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { RowBones } from "./bones.tsx";
import type { Keeper, Row } from "./keeper.ts";
import { RowLine, RowsFrame } from "./rows-table.tsx";
import { questionOf, type Question } from "./show.ts";

type Shown = { chosen?: ReadonlyMap<number, Row>; onChoose?: Keeper["choose"] };
/** The first page is already in the page of the server. */
export type DrawnRows = Drawn<typeof rowsOfDraft>;

/** The rows of the draft, in pages. `chosen` are the ones whose card was chosen after they were read, and `old` when the draft is another one now. */
export function RowsList({ question, drawn, old = false, ...shown }: Shown & { question: Question; drawn?: DrawnRows; old?: boolean }) {
  const t = useT("importFile.rows");
  const live = useLive(rowsOfDraft, questionOf(question, 1), drawn);
  const [open, more] = useOpenPages(live.data?.pages ?? 1);
  if (live.error && !live.data) return <Failed code={live.error.code} again={live.again} />;
  if (live.data?.total === 0) return <p data-old={old || live.old || undefined} className="later py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <div data-old={old || live.old || undefined} aria-busy={old || live.old || undefined} className="later">
      <RowsFrame>
        {live.data ? <Lines page={live.data} {...shown} /> : <RowBones rows={8} />}
        {Array.from({ length: open - 1 }, (_, i) => <NextPage key={i} question={question} page={i + 2} {...shown} />)}
      </RowsFrame>
      {live.data && <MorePages total={live.data.total} open={open} onMore={more} />}
    </div>
  );
}

const Lines = ({ page: { items }, chosen, onChoose }: Shown & { page: OutputOf<typeof rowsOfDraft> }): ReactNode =>
  <TableBody>{items.map((row) => <RowLine key={row.line} row={chosen?.get(row.line) ?? row} onChoose={onChoose} />)}</TableBody>;

function NextPage({ question, page, ...shown }: Shown & { question: Question; page: number }) {
  const live = useLive(rowsOfDraft, questionOf(question, page));
  if (live.data) return <Lines page={live.data} {...shown} />;
  if (live.error) return <TableBody><TableRow><TableCell colSpan={8} className="whitespace-normal"><Failed code={live.error.code} again={live.again} /></TableCell></TableRow></TableBody>;
  return <RowBones rows={PAGE_SIZE} />;
}
