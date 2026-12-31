"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { TotalAmount } from "@/components/app/amount.tsx";
import { Bone, RowBones } from "@/components/app/bones.tsx";
import { Page, Panel } from "@/components/app/panel.tsx";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { Total } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useGame, withGame } from "@/lib/game.ts";

/** The copies, and under them what they are worth and how many have no price. */
export function CopiesAndValue({ copies, value }: { copies: number; value: z.output<typeof Total> }) {
  const t = useT("deletedUsers");
  const words = useT("common");
  const { integer } = useFormat();
  return (
    <span className="shrink-0 text-right tabular-nums">
      <span className="block text-sm">{words("copies", { n: copies })}</span>
      {copies > 0 && (
        <span className="block text-xs text-muted-foreground">
          <TotalAmount total={value} as="round" />
          {value.priced > 0 && value.unpriced > 0 && <span className="max-sm:block"><span className="max-sm:hidden"> · </span>{t("leftOut", { n: integer(value.unpriced) })}</span>}
        </span>
      )}
    </span>
  );
}

export function Nothing({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <Panel>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{title}</EmptyTitle>
          {text && <EmptyDescription>{text}</EmptyDescription>}
        </EmptyHeader>
        {children && <EmptyContent>{children}</EmptyContent>}
      </Empty>
    </Panel>
  );
}

/** The user is not in the panel any more. The page behind is the one of that user, so the list takes its place, also for Back. */
export function useLeave() {
  const t = useT("deletedUsers");
  const router = useRouter();
  const list = withGame("/deleted-users", useGame());
  const toList = () => router.replace(list);
  return {
    done: (message: string) => { toast.success(message); toList(); },
    /** Another window was faster. More than one part of the page can hear it. */
    gone: () => { toast.error(t("gone"), { id: "deleted-user-gone" }); toList(); },
  };
}

/** It says nothing about the panel, because who asks for the page may not be the administrator. */
export function UnknownYet() {
  return (
    <Page>
      <Bone className="h-9 w-56" />
      <Panel bodyClassName="py-1"><RowBones rows={4} /></Panel>
    </Page>
  );
}
