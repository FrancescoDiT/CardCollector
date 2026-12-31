"use client";
import { ArrowDownWideNarrowIcon, ArrowUpNarrowWideIcon, BookOpenIcon, LayoutGridIcon, ListChecksIcon, TableIcon, XIcon } from "lucide-react";
import { PickOne } from "@/components/app/fields.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Button } from "@/components/ui/button";
import { FIRST_DIRECTION, Sort } from "@/contracts/cards.ts";
import { CardView } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useScreen } from "./screen.ts";

const ICONS = { grid: LayoutGridIcon, table: TableIcon, binder: BookOpenIcon };

/** The order on the left, the selection and the view on the right. */
export function ListControls() {
  const t = useT("cards");
  const { list: { sort, direction }, change, view, totals, selection, selectButton } = useScreen();
  const turn = t(direction);
  const select = t(selection.on ? "select.stop" : "select.start");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <PickOne
        label={t("sort")}
        value={sort}
        onChange={(next) => { if (next !== sort) change({ sort: next, direction: FIRST_DIRECTION[next] }); }}
        options={Sort.options.map((value) => ({ value, label: t(`by.${value}`) }))}
        className="max-w-fit min-w-0 grow basis-32 bg-card dark:bg-card dark:hover:bg-muted *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"
      />
      <Button variant="outline" size="icon" aria-label={turn} title={turn} onClick={() => change({ direction: direction === "desc" ? "asc" : "desc" })} className="bg-card dark:bg-card dark:hover:bg-muted">
        {direction === "desc" ? <ArrowDownWideNarrowIcon /> : <ArrowUpNarrowWideIcon />}
      </Button>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        {view !== "binder" && (
          <Button ref={selectButton} variant={selection.on ? "secondary" : "ghost"} disabled={!totals} aria-pressed={selection.on} aria-label={select} title={select} onClick={selection.on ? selection.stop : selection.start}>
            {selection.on ? <XIcon /> : <ListChecksIcon />}
            <span className="hidden md:inline">{select}</span>
          </Button>
        )}
        <Segmented
          label={t("view")}
          value={view}
          onChange={(next) => {
            if (next !== view) change({ view: next });
            // After a click the arrows are for the pages of the binder. With the keyboard they go on choosing the view.
            const button = document.activeElement;
            if (next === "binder" && button instanceof HTMLElement && !button.matches(":focus-visible")) button.blur();
          }}
          options={CardView.options.map((value) => {
            const Icon = ICONS[value];
            return { value, title: t(`views.${value}`), label: <><Icon className="size-3.5" /><span className="sr-only md:not-sr-only">{t(`views.${value}`)}</span></> };
          })}
        />
      </div>
    </div>
  );
}
