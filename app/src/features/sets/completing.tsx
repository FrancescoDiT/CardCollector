"use client";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Meter } from "@/components/charts/bars.tsx";
import { Button } from "@/components/ui/button";
import type { create } from "@/contracts/collections.ts";
import { colorOf, CoverSwatch, NewCollection } from "@/features/collections/index.ts";
import type { SetDoors } from "@/features/custom-sets/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import type { CustomSet } from "./custom-set-head.tsx";

/** The collections that complete a custom set, each with the places that its own copies fill. */
export function Completing({ set: { customSetId, name, games, cards, collections }, onCreate, setDoors }: { set: CustomSet; onCreate: Action<typeof create>; setDoors: SetDoors }) {
  const t = useT("customSets");
  const { integer } = useFormat();
  const [starting, setStarting] = useState(false);
  return (
    <Panel
      title={t("page.completing")}
      action={<Button variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setStarting(true)}><PlusIcon />{t("page.completingNew")}</Button>}
    >
      {collections.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("page.completingNone")}</p>
      ) : (
        <ul className="-my-2 divide-y">
          {collections.map(({ collectionId, name, hue, have }) => (
            <li key={collectionId} className="relative flex items-center gap-3 py-2">
              <CoverSwatch hue={hue} />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <AppLink
                    prefetch={false}
                    href={`/collections/${collectionId}`}
                    title={name}
                    className="truncate font-medium outline-none after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                  >
                    {name}
                  </AppLink>
                  <span className="collector-line shrink-0 text-xs">{t("progress", { have: integer(have), total: integer(cards) })}</span>
                </p>
                <Meter className="mt-1.5" ratio={have / Math.max(1, cards)} color={colorOf(games)} label={name} />
              </div>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </li>
          ))}
        </ul>
      )}
      <NewCollection open={starting} onOpenChange={setStarting} onCreate={onCreate} setDoors={setDoors} start={{ choice: { kind: "customSet", customSetId }, name, games, cards }} />
    </Panel>
  );
}
