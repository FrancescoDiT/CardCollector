"use client";
import { BellIcon, BellRingIcon } from "lucide-react";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import type { remind } from "@/contracts/sets.ts";
import { useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { useRelease } from "@/components/cards/use-release.ts";
import type { SetRow } from "./release-row.tsx";

/** Asks for a notice on the day of the release, or takes the request back. With `short` a narrow list shows only the icon. */
export function ReminderButton({ set: { setId, name: { text: name }, releasedOn, reminder }, onRemind, short = false, className }: {
  set: Pick<SetRow, "setId" | "name" | "releasedOn" | "reminder">;
  onRemind: Action<typeof remind>;
  short?: boolean;
  className?: string;
}) {
  const t = useT("sets.remind");
  const { day } = useRelease(releasedOn);
  const send = useSender(onRemind);
  const [press, off] = useOnce(async () => {
    const answer = await send({ setId, on: !reminder });
    if (!answer.ok) sayRefused(answer.error);
    else if (answer.changeId) sayWithUndo(reminder ? t("off", { name }) : day ? t("on", { name, date: day }) : t("onWithoutDate", { name }), answer.changeId);
    return answer;
  }, useBlock());
  const on = off ? !reminder : reminder; // at once, before the page is drawn again
  return (
    <Button size="sm" variant={on ? "default" : "outline"} aria-pressed={on} aria-label={t("about", { name })} title={t("button")} aria-disabled={off || undefined} onClick={() => void press()} className={className}>
      {on ? <BellRingIcon /> : <BellIcon />}
      <span className={cn(short && "sr-only @2xl:not-sr-only")}>{t("button")}</span>
    </Button>
  );
}
