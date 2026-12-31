"use client";
import { Panel } from "@/components/app/panel.tsx";
import { PriceNotice, type Reached } from "@/features/notices/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { ViewAll } from "./view-all.tsx";

/** The prices that were reached: the alerts first, then the wishes. */
export function WorthALook({ notices }: { notices: readonly Reached[] }) {
  const t = useT("home.worthALook");
  return (
    <Panel title={t("title")} description={t("hint")} action={<ViewAll href="/wishlist" />}>
      <ul className="-m-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {notices.map((notice) => <li key={JSON.stringify(notice.key)} className="min-w-0"><PriceNotice notice={notice} /></li>)}
      </ul>
    </Panel>
  );
}
