"use client";
import { RotateCcwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { canReset, type reset } from "@/contracts/settings.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender, UNSURE, type Action } from "@/lib/calls.ts";
import { reread } from "@/lib/reread.ts";
import { cn } from "@/lib/utils.ts";
import { SectionIndex } from "./section-index.tsx";
import { SECTIONS, type Blocks } from "./sections.tsx";

export function SettingsScreen({ onReset, ...blocks }: Blocks & { onReset: Action<typeof reset> }) {
  const t = useT("settings");
  const { settings: { nav } } = useFrame();
  return (
    // The height of the header, which stays on top: two rows on a phone and with the navigation in the top bar.
    <Page className={cn("[--header:6.0625rem]", nav !== "top" && "md:[--header:3.5625rem]")}>
      <PageHeader title={t("title")} description={t("subtitle")}><ResetButton onReset={onReset} /></PageHeader>
      <div className="flex flex-col gap-(--space-gap) lg:flex-row lg:gap-6">
        <SectionIndex />
        <div className="flex min-w-0 flex-1 flex-col gap-(--space-gap)">
          {SECTIONS.map(({ id, Content }) => (
            <div key={id} id={id} className="scroll-mt-[calc(var(--header)+4rem)] lg:scroll-mt-[calc(var(--header)+1.5rem)]"><Content {...blocks} /></div>
          ))}
        </div>
      </div>
    </Page>
  );
}

function ResetButton({ onReset }: { onReset: Action<typeof reset> }) {
  const t = useT("settings");
  const router = useRouter();
  const { settings } = useFrame();
  const send = useSender(onReset);
  const [press, waiting] = useOnce(async () => {
    const answer = await send({});
    if (!answer.ok) {
      sayRefused(answer.error);
      if (UNSURE.includes(answer.error.code)) void reread(router);
    } else if (answer.changeId) sayWithUndo(t("resetDone"), answer.changeId);
    return answer;
  });
  const off = waiting || !canReset(settings);
  return <Button variant="outline" aria-disabled={off || undefined} onClick={() => { if (!off) void press(); }}><RotateCcwIcon />{t("reset")}</Button>;
}
