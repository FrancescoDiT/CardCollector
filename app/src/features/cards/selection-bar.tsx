"use client";
import { XIcon } from "lucide-react";
import { flushSync } from "react-dom";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Button } from "@/components/ui/button";
import { ids, selection as numbers } from "@/contracts/cards.ts";
import { MAX_SELECTED } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { read } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { AddToCollection } from "./add-to-collection.tsx";
import { PutAway } from "./put-away.tsx";
import { useScreen } from "./screen.ts";

/** How many copies of the chosen cards can be moved, and where. It stays above the bar of a phone and above the dock. `total` are the rows of the list. */
export function SelectionBar({ total }: { total: number }) {
  const t = useT("cards.select");
  const { integer } = useFormat();
  const { settings: { nav } } = useFrame();
  const { question, selection: { chosen, full, add, clear, stop }, selectButton } = useScreen();
  const holdingIds = [...chosen];
  const { data, old } = useLive(numbers, chosen.size > 0 ? { holdingIds, filters: question.filters, game: question.game } : null);
  const [all, asking] = useOnce(async () => {
    const answer = await read(ids, question);
    if (answer?.ok) add(answer.data.holdingIds);
    else if (answer) sayRefused(answer.error);
  });
  // Every row of the list, or as many as can be moved together.
  const every = full || (data !== null && !old && total > 0 && data.rows - data.hidden === total);
  // The bar goes away with the keyboard inside.
  const done = () => {
    flushSync(stop);
    selectButton.current?.focus({ preventScroll: true });
  };
  return (
    <div data-selection-bar className={cn("sticky bottom-28 z-20 mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg md:w-fit", nav === "dock" ? "md:bottom-24" : "md:bottom-4")}>
      <div role="status" className="min-w-0 flex-1 text-sm md:mr-4 md:min-w-44">
        {chosen.size === 0 ? <span className="text-muted-foreground">{t("hint")}</span> : (
          <>
            <span className="block font-medium">{t("count", { n: chosen.size })}{full && <span className="font-normal text-muted-foreground"> · {t("most", { n: integer(MAX_SELECTED) })}</span>}</span>
            <span data-old={old || undefined} className="later block text-xs text-muted-foreground">
              {/* The line is there before its numbers, so the bar does not move. */}
              {data ? <>{t("free", { free: integer(data.free), copies: integer(data.copies) })}{data.hidden > 0 && ` · ${t("hidden", { n: data.hidden })}`}</> : "\u00a0"}
            </span>
          </>
        )}
      </div>
      <Button variant="ghost" aria-disabled={asking || undefined} onClick={every ? clear : () => void all()}>
        {every ? t("none") : total > MAX_SELECTED ? t("first", { n: integer(MAX_SELECTED), total: integer(total) }) : t("all", { n: integer(total) })}
      </Button>
      <div className="flex gap-2 max-lg:order-last max-lg:w-full max-lg:*:flex-1">
        <PutAway holdingIds={holdingIds} numbers={data} done={done} />
        <AddToCollection holdingIds={holdingIds} numbers={data} done={done} />
      </div>
      <Button variant="ghost" size="icon" aria-label={t("stop")} title={t("stop")} onClick={done}><XIcon /></Button>
    </div>
  );
}
