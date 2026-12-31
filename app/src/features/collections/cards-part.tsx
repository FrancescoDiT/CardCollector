"use client";
import { BookOpenIcon, CheckIcon, TableIcon } from "lucide-react";
import { Bone } from "@/components/app/bones.tsx";
import { PickOne } from "@/components/app/fields.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { SearchField } from "@/components/app/search-field.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { BinderBones } from "@/components/binder/cover.tsx";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BinderOrder, type binder, type copies } from "@/contracts/collections.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import type { Drawn } from "@/lib/live.tsx";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { BinderPart } from "./binder-part.tsx";
import { EmptyCollection } from "./nothing.tsx";
import { useScreen, type One } from "./screen.ts";
import { TableBones, TablePart } from "./table-part.tsx";
import type { Layout } from "./view.ts";

type Order = (typeof BinderOrder.options)[number];
/** What the server has read, for the view that the address asks for. */
export type First = { pages: Drawn<typeof binder>; rows?: undefined } | { rows: Drawn<typeof copies>; pages?: undefined };

/** The cards of a collection, in the binder or in the table. */
export function CardsPart({ collection, first }: { collection: One; first: First }) {
  const { name, goal, copies } = collection;
  const { view } = useScreen();
  const area = useKeptFocus<HTMLElement>();
  const missing = goal !== null && view.missing;
  return (
    <section ref={area} tabIndex={-1} aria-label={name} className="flex flex-col gap-(--space-gap) outline-none">
      {(copies > 0 || goal) && <Controls collection={collection} />}
      {copies === 0 && !missing ? <EmptyCollection collection={collection} />
        : view.view === "binder" ? <BinderPart collection={collection} drawn={first.pages} /> : <TablePart collection={collection} drawn={first.rows} />}
    </section>
  );
}

const FIELD = "bg-card dark:bg-card";

/** Search and order on the left. The missing cards, the order to keep and the view on the right. */
function Controls({ collection: { takes, goal, copies, games } }: { collection: One }) {
  const t = useT("collections");
  const { view, asked, change } = useScreen();
  const usual: Order = takes.kind === "customSet" ? "number" : "hand";
  const missing = goal !== null && view.missing;
  // The places of the missing cards follow the numbers.
  const order = missing ? "number" : (view.order ?? usual);
  const hidden = games.reduce((sum, one) => sum + one.copies, 0) > copies;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <SearchField
        value={view.search}
        onChange={(search) => change({ search })}
        label={t(takes.kind === "set" ? "search.oneSet" : "search.label")}
        className={`${FIELD} sm:max-w-md sm:min-w-64 sm:flex-1`}
      />
      <PickOne
        label={t("order.label")}
        value={order}
        onChange={(next) => { if (next !== order) change({ order: next === usual ? null : next, missing: goal === null }); }}
        options={BinderOrder.options.map((value) => ({ value, label: t(`order.${value === "number" && takes.kind === "customSet" ? "set" : value}`) }))}
        className={`${FIELD} w-fit dark:hover:bg-muted`}
      />
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {/* Before the switch that makes it come and go, which so stays under the pointer. */}
        {view.view === "binder" && order !== "hand" && !missing && !hidden && !asked.search && !view.search.trim() && copies > 0 && <KeepOrder order={order} usual={usual} />}
        {goal && (
          <label className="mr-1 flex items-center gap-2 text-sm">
            <Switch checked={view.missing} onCheckedChange={(on) => change({ missing: on })} />
            {t("arrange.missing")}
          </label>
        )}
        <Segmented
          label={t("view.label")}
          value={view.view}
          onChange={(next) => {
            if (next !== view.view) change({ view: next });
            // After a click the arrows are for the pages of the binder. With the keyboard they go on choosing the view.
            const button = document.activeElement;
            if (next === "binder" && button instanceof HTMLElement && !button.matches(":focus-visible")) button.blur();
          }}
          options={[
            { value: "binder", title: t("view.binder"), label: <><BookOpenIcon className="size-3.5" />{t("view.binder")}</> },
            { value: "table", title: t("view.table"), label: <><TableIcon className="size-3.5" />{t("view.table")}</> },
          ]}
        />
      </div>
    </div>
  );
}

/** Gives every card the pocket that it has on the screen. Its undo also shows again the order that was there. */
function KeepOrder({ order, usual }: { order: Exclude<Order, "hand">; usual: Order }) {
  const t = useT("collections.arrange");
  const { collectionId, doors, view, change } = useScreen();
  const send = useSender(doors.onKeepOrder);
  const [keep, off] = useOnce(async () => {
    const answer = await send({ collectionId, order });
    if (!answer.ok) sayRefused(answer.error);
    else {
      const hand = usual === "hand" ? null : "hand";
      change((now) => ({ order: hand, page: now.page }));
      if (answer.changeId) sayWithUndo(t("kept"), answer.changeId, () => change((now) => (now.order === hand ? { order: view.order, page: now.page } : null)));
    }
    return answer;
  });
  return <Button variant="outline" className="bg-card" aria-disabled={off || undefined} onClick={() => void keep()}><CheckIcon />{t("keep")}</Button>;
}

/** Before the first answer. */
export function CardsBones({ layout }: { layout: Layout }) {
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <div aria-hidden className="flex flex-wrap items-center gap-2">
        <Bone className="h-8 w-full rounded-lg sm:max-w-md sm:min-w-64 sm:flex-1" />
        <Bone className="h-8 w-28 rounded-lg" />
        <Bone className="h-8 w-40 rounded-lg sm:ml-auto" />
      </div>
      {layout === "binder" ? <BinderBones /> : <TableBones />}
    </div>
  );
}
