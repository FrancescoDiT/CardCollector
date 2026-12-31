"use client";
import { HistoryIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { useFormat, useT } from "@/i18n/use-t.ts";

/**
 * After a movement with an old date: the value of the past days is computed again some minutes later. `from` is `waitingFrom` of a live block, and `again` asks
 * it once more every minute, as long as there is a day to wait for.
 */
export function ChartFollows({ from, again }: { from: string | null | undefined; again: () => void }) {
  const t = useT("copies");
  const { dayLong } = useFormat();
  const ask = useRef(again);
  useEffect(() => { ask.current = again; });
  useEffect(() => {
    if (!from) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") ask.current(); }, 60_000);
    return () => clearInterval(timer);
  }, [from]);
  if (!from) return null;
  return (
    <p role="status" className="flex items-start gap-2 text-xs text-muted-foreground">
      <HistoryIcon aria-hidden className="mt-px size-3.5 shrink-0" />
      {t("chartFollows", { date: dayLong(from) })}
    </p>
  );
}
