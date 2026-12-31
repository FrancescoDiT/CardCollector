"use client";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { WordBone } from "@/components/app/bones.tsx";
import { Button } from "@/components/ui/button.tsx";
import { useT } from "@/i18n/use-t.ts";
import { GAP, SHEET } from "./binder-page.tsx";
import type { Side } from "./curl.ts";
import { PocketBones } from "./pocket.tsx";
import { POCKETS } from "./pockets.ts";

/** The cover around the pages. The margin is its padding and its border. */
export const COVER = "mx-auto w-full max-w-[60rem] rounded-xl border p-2 outline-none [--page-margin:0.5625rem] sm:p-3 sm:[--page-margin:0.8125rem]";
const ARROW = "text-inherit hover:bg-foreground/10 hover:text-inherit aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent dark:hover:bg-foreground/10";

/** Which pages are open, between the two arrows. `turn` is null on the side where there are no other pages. */
export function Pager({ children, turn }: { children: ReactNode; turn: (side: Side) => (() => void) | null }) {
  const t = useT("binder");
  const arrow = (side: Side) => {
    const press = turn(side);
    return (
      <Button variant="ghost" size="icon" className={ARROW} aria-label={t(side < 0 ? "previous" : "next")} aria-disabled={!press} onClick={press ?? undefined}>
        {side < 0 ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      </Button>
    );
  };
  return (
    <div className="mb-2 flex items-center justify-between gap-2 sm:mb-3">
      {arrow(-1)}
      <p aria-live="polite" className="text-sm font-medium tabular-nums">{children}</p>
      {arrow(1)}
    </div>
  );
}

/** The words for a wide screen, which shows two pages, and for a narrow one. The style sheet chooses, because the server does not know the width. */
export const OnWidth = ({ narrow, wide }: { narrow: ReactNode; wide: ReactNode }) => (
  <>
    <span className="lg:hidden">{narrow}</span>
    <span className="max-lg:hidden">{wide}</span>
  </>
);

/** Stands for a number that is not known yet. No text has it. */
const HOLE = "\u0000";
const Numbers = ({ text }: { text: string }) => text.split(HOLE).map((words, i) => <Fragment key={i}>{i > 0 && <WordBone chars={2} />}{words}</Fragment>);

/** The binder before its first answer. */
export function BinderBones() {
  const t = useT("binder");
  const sheet = <div className={SHEET}>{Array.from({ length: POCKETS }, (_, i) => <div key={i} className="min-w-0"><PocketBones /></div>)}</div>;
  return (
    <div role="region" aria-label={t("region")} className={`${COVER} bg-muted/40`}>
      <Pager turn={() => null}>
        <OnWidth narrow={<Numbers text={t("page", { page: HOLE, pages: HOLE })} />} wide={<Numbers text={t("pages", { left: HOLE, right: HOLE, pages: HOLE })} />} />
      </Pager>
      <div aria-hidden style={{ gap: GAP }} className="grid lg:grid-cols-2">
        {sheet}
        <div className="grid max-lg:hidden">{sheet}</div>
      </div>
    </div>
  );
}
