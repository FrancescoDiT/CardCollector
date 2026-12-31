"use client";
import { useEffect, useEffectEvent, useRef, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { InputOf, OutputOf, Reading } from "@/contracts/core.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { Around } from "@/lib/block.tsx";
import { useLive } from "@/lib/live.tsx";
import { Failed } from "./later.tsx";

type List<Op extends Reading> = {
  contract: Op;
  /** The question of the first page. */
  input: InputOf<Op>;
  /** What holds the place of a page that is still coming. */
  bones: ReactNode;
  /** What a row is, for the sentence of a page that did not come. A table gives a row with one cell. */
  Row?: "li" | "div" | ComponentType<{ children: ReactNode }>;
  /** For a list of something that can go away meanwhile: a page answers that it is not there any more. */
  onGone?: () => void;
  children: (answer: OutputOf<Op>) => ReactNode;
};

/**
 * The pages of a list after the first one, which the server has drawn with its block. They go in the same list as the first rows, each with its own reading:
 * `<ul>{rows(first)}<NextPages contract={list} input={input} open={open} bones={…}>{rows}</NextPages></ul>`. `open` counts the first one too.
 */
export function NextPages<Op extends Reading>({ open, ...list }: List<Op> & { open: number }) {
  return Array.from({ length: open - 1 }, (_, i) => <OnePage key={i} {...list} page={i + 2} />);
}

function OnePage<Op extends Reading>({ contract, input, page, bones, Row = "li", onGone, children }: List<Op> & { page: number }) {
  const live = useLive(contract, { ...(input as object), page } as InputOf<Op>);
  const gone = onGone !== undefined && live.error?.code === "notFound";
  const leave = useEffectEvent(() => onGone?.());
  useEffect(() => { if (gone) leave(); }, [gone]);
  if (live.error && !live.data && !gone) return <Row className="col-span-full"><Failed code={live.error.code} again={live.again} /></Row>;
  return live.data ? <Around value={live}>{children(live.data)}</Around> : bones;
}

/** Opens the next page, as long as there is one. With `byItself` also when its button comes near, for a list that is the end of its page. */
export function MorePages({ total, open, onMore, byItself = false }: { total: number; open: number; onMore: () => void; byItself?: boolean }) {
  const left = total - open * PAGE_SIZE;
  return left > 0 && <More key={open} n={Math.min(PAGE_SIZE, left)} onMore={onMore} byItself={byItself} />; // another one at every page, which starts to watch again
}

function More({ n, onMore, byItself }: { n: number; onMore: () => void; byItself: boolean }) {
  const t = useT("history");
  const place = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  useEffect(() => { more.current = onMore; });
  useEffect(() => {
    if (!byItself) return;
    const watch = new IntersectionObserver((entries) => { if (entries.some(({ isIntersecting }) => isIntersecting)) more.current(); }, { rootMargin: "800px 0px" });
    watch.observe(place.current!);
    return () => watch.disconnect();
  }, [byItself]);
  return <div ref={place} className="mt-6 flex justify-center"><Button variant="outline" onClick={onMore}>{t("more", { n })}</Button></div>;
}
