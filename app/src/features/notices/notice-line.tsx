"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { AppLink } from "@/components/app/app-link.tsx";
import type { NoticeKey } from "@/contracts/notices.ts";
import { useT } from "@/i18n/use-t.ts";
import { useReadLines } from "./read-lines.ts";

export type LineProps = {
  /** With a dot at its end. */
  unread?: boolean;
  /** For a window that closes. */
  onOpen?: () => void;
};

/** A line of the bell or of the overview. Opening it marks it as read, and nobody waits for that: a line that stays unread is only seen once more. */
export function NoticeLine({ noticeKey, href, picture, title, text, unread = false, onOpen }: LineProps & {
  noticeKey: z.output<typeof NoticeKey>;
  href: string;
  picture: ReactNode;
  title: ReactNode;
  text: ReactNode;
}) {
  const t = useT("notices");
  const read = useReadLines();
  return (
    <AppLink
      prefetch={false}
      href={href}
      onClick={() => { void read([noticeKey]); onOpen?.(); }}
      className="flex items-center gap-3 rounded-md px-2 py-1.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex w-9 shrink-0 justify-center">{picture}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground tabular-nums">{text}</span>
      </span>
      {unread && <span className="size-2 shrink-0 rounded-full bg-primary" title={t("unread")}><span className="sr-only">{t("unread")}</span></span>}
    </AppLink>
  );
}
