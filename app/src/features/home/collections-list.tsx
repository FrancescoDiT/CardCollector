"use client";
import type { ReactNode } from "react";
import { TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { collections } from "@/contracts/overview.ts";
import { CoverSwatch } from "@/features/collections/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { NameBones } from "./name-bones.tsx";
import { ViewAll } from "./view-all.tsx";

const ROW = "flex items-center gap-3 py-2.5";

function Collections({ children }: { children: ReactNode }) {
  const t = useT("home.collections");
  return <Panel title={t("title")} action={<ViewAll href="/collections" />}>{children}</Panel>;
}

export function CollectionsList({ items, others }: OutputOf<typeof collections>) {
  const t = useT("home.collections");
  const words = useT("common");
  const { integer } = useFormat();
  if (items.length === 0) return <Collections><p className="text-sm text-muted-foreground">{t("none")}</p></Collections>;
  return (
    <Collections>
      <ul className="-my-2 divide-y">
        {items.map(({ collectionId, name, hue, copies, value }) => {
          const content = (
            <>
              <CoverSwatch hue={hue} className="h-9 w-7" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{name}</span>
                <span className="block text-xs text-muted-foreground">{words("copies", { n: copies })}</span>
              </span>
              <TotalAmount total={value} as="round" className="text-sm" />
            </>
          );
          return (
            <li key={collectionId}>
              <AppLink prefetch={false} href={`/collections/${collectionId}`} className={`${ROW} rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50`}>{content}</AppLink>
            </li>
          );
        })}
      </ul>
      {others > 0 && <p className="mt-4 text-xs text-muted-foreground">{t("others", { n: integer(others) })}</p>}
    </Collections>
  );
}

export const CollectionsBones = () => (
  <Collections>
    <div aria-hidden className="-my-2 divide-y">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className={ROW}><Bone className="h-9 w-7 shrink-0 rounded-[4px]" /><NameBones i={i} /><span className="text-sm"><WordBone chars={7} /></span></div>
      ))}
    </div>
  </Collections>
);
