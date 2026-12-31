"use client";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { toast } from "sonner";
import { Bone, widthOf } from "@/components/app/bones.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { useDayOf } from "@/components/app/moment.tsx";
import { Button } from "@/components/ui/button";
import type { endSession, sessions } from "@/contracts/accounts.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";

type Session = OutputOf<typeof sessions>["sessions"][number];
const PHONES: readonly (string | null)[] = ["iPhone", "iPad", "Android"];

/** The browsers where the person is signed in, this one first. */
export function SessionList({ sessions, onEnd }: { sessions: readonly Session[]; onEnd: Action<typeof endSession> }) {
  const t = useT("accounts.sessions");
  return (
    <>
      <ul className="-my-3 divide-y">{sessions.map((session) => <SessionRow key={session.sessionId} session={session} onEnd={onEnd} />)}</ul>
      {sessions.length === 1 && <p className="mt-3 text-xs text-muted-foreground">{t("alone")}</p>}
    </>
  );
}

function SessionRow({ session: { sessionId, current, browser, system, signedInAt }, onEnd }: { session: Session; onEnd: Action<typeof endSession> }) {
  const t = useT("accounts.sessions");
  const day = useFormat().dayOfMonth(useDayOf()(signedInAt));
  const name = browser && system ? t("name", { browser, system }) : (browser ?? system ?? t("another"));
  const send = useSender(onEnd);
  const [end, off] = useOnce(async () => {
    const answer = await send({ sessionId });
    if (answer.ok) toast.success(t("ended", { name }));
    else sayRefused(answer.error);
    return answer;
  }, useBlock());
  const Icon = PHONES.includes(system) ? SmartphoneIcon : MonitorIcon;
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className={cn("block text-xs", current ? "text-positive" : "text-muted-foreground")}>{t(current ? "this" : "since", { day })}</span>
      </span>
      {!current && <Button variant="outline" size="sm" aria-label={t("endOf", { name, day })} aria-disabled={off || undefined} onClick={() => void end()}>{t("end")}</Button>}
    </li>
  );
}

export function SessionsBones() {
  return (
    <div aria-hidden className="-my-3 divide-y">
      {[0, 1].map((i) => (
        <div key={i} className="flex h-[3.75rem] items-center gap-3">
          <Bone className="size-5 shrink-0" />
          <Bone className="h-3.5" style={{ width: `calc(${widthOf(i)} * 0.5)` }} />
        </div>
      ))}
    </div>
  );
}
