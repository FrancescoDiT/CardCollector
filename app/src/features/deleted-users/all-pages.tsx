"use client";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { z } from "zod";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import type { Reading } from "@/contracts/core.ts";
import { useLive } from "@/lib/live.tsx";
import { useLeave } from "./parts.tsx";

type Paged = Reading<z.ZodType, z.ZodType<{ total: number }>>;

/** One of the lists of a closed account, read when its view is opened. `frame` puts the panel and the titles around the rows, `none` is in place of an empty one. */
export function AllPages<Op extends Paged>({ contract, input, waiting, none, frame, ...rows }: Pick<ComponentProps<typeof NextPages<Op>>, "contract" | "input" | "bones" | "Row" | "children"> & {
  waiting: ReactNode;
  none: ReactNode;
  frame: (rows: ReactNode) => ReactNode;
}) {
  const asks = JSON.stringify(input);
  const [open, setOpen] = useState({ asks, pages: 1 }); // the results of other words start again from the first page
  const pages = open.asks === asks ? open.pages : 1;
  const { data, error, old, again } = useLive(contract, input);
  const { gone } = useLeave();
  const left = error?.code === "notFound";
  const leave = useRef(gone);
  useEffect(() => { leave.current = gone; });
  useEffect(() => { if (left) leave.current(); }, [left]);
  if (!data) return error ? !left && <Failed code={error.code} again={again} /> : <Waiting>{waiting}</Waiting>;
  const { total } = data as { total: number };
  return (
    <div data-old={old || undefined} className="later">
      {error && !left && <Failed code={error.code} again={again} />}
      {total === 0 ? none : frame(
        <>
          {rows.children(data)}
          <NextPages<Op> contract={contract} input={input} open={pages} onGone={gone} {...rows} />
        </>,
      )}
      <MorePages total={total} open={pages} onMore={() => setOpen({ asks, pages: pages + 1 })} byItself />
    </div>
  );
}
