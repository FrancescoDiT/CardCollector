"use client";
import { ChevronRightIcon } from "lucide-react";
import { AppLink } from "@/components/app/app-link.tsx";
import { useDayOf } from "@/components/app/moment.tsx";
import { Page, PageHeader, Panel } from "@/components/app/panel.tsx";
import { UserMark } from "@/components/app/user-mark.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { list } from "@/contracts/deleted-users.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { CopiesAndValue, Nothing } from "./parts.tsx";

export function UsersScreen({ users }: OutputOf<typeof list>) {
  const t = useT("deletedUsers");
  const { dayMedium } = useFormat();
  const dayOf = useDayOf();
  return (
    <Page>
      <PageHeader title={useT("common.nav")("deletedUsers")} description={t("text")} />
      {users.length === 0 ? <Nothing title={t("empty.title")} text={t("empty.text")} /> : (
        <>
          <Panel bodyClassName="px-0 py-1">
            <ul className="divide-y">
              {users.map(({ userId, name, deletedAt, copies, value }) => (
                <li key={userId}>
                  <AppLink href={`/deleted-users/${userId}`} className="flex items-center gap-3 px-(--space-pad) py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
                    <UserMark name={name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{name}</span>
                      <span className="block text-xs text-muted-foreground">{t("closedOn", { day: dayMedium(dayOf(deletedAt)) })}</span>
                    </span>
                    <CopiesAndValue copies={copies} value={value} />
                    <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </AppLink>
                </li>
              ))}
            </ul>
          </Panel>
          <p className="text-xs text-muted-foreground">{t("lastNight")}</p>
        </>
      )}
    </Page>
  );
}
