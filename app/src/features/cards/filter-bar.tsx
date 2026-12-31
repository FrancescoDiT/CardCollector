"use client";
import { ChevronDownIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Bone } from "@/components/app/bones.tsx";
import { SearchField } from "@/components/app/search-field.tsx";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { FilterGroup, type FilterName } from "@/contracts/cards.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { cn } from "@/lib/utils.ts";
import { countOf, FilterOptions, filtersOf, toggled, type Group } from "./filter-options.tsx";
import { useLabels, valuesOf } from "./labels.tsx";
import { cleared } from "./no-cards.tsx";
import { useScreen } from "./screen.ts";

const SOLID = "bg-card dark:bg-card dark:hover:bg-muted"; // the background of the page moves behind it
const LISTS = FilterGroup.options.flatMap(filtersOf);
const EVERY: readonly FilterName[] = ["query", ...LISTS];

/** The search and the filters: a small window for each one, or one sheet on a phone. `children` are the saved filters, between the bar and what is chosen. */
export function FilterBar({ children }: { children: ReactNode }) {
  const t = useT("cards");
  const { list: { filters }, filter } = useScreen();
  const bar = useRef<HTMLDivElement>(null);
  const toSearch = () => { if (!pressedWithFinger()) bar.current?.querySelector("input")?.focus(); };
  return (
    <div ref={bar} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {/* A name copied from a table of a program can have a tab inside. */}
        <SearchField value={filters.query} onChange={(text) => filter(() => ({ query: text.replace(/\s/g, " ") }))} label={t("search")} className="min-w-0 flex-1 bg-card md:min-w-60 dark:bg-card" />
        <div className="hidden flex-wrap gap-1.5 md:flex lg:gap-2">{FilterGroup.options.map((group) => <GroupWindow key={group} group={group} />)}</div>
        <FilterSheet />
      </div>
      {children}
      <Chips toSearch={toSearch} />
    </div>
  );
}

function CountBadge({ n }: { n: number }) {
  const { integer } = useFormat();
  if (n === 0) return null;
  return <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground tabular-nums">{integer(n)}</span>;
}

function GroupWindow({ group }: { group: Group }) {
  const t = useT("cards");
  const { list: { filters }, filter } = useScreen();
  const chosen = countOf(group, filters);
  const panel = useRef<HTMLDivElement>(null);
  const clear = () => {
    panel.current?.focus(); // the button goes away with its press
    filter(() => cleared(filtersOf(group)));
  };
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className={cn(SOLID, chosen > 0 && "border-primary/60 dark:border-primary/60")} />}>
        {t(`filter.${group}`)}
        {/* The number takes the place of the arrow, so the row does not move. */}
        {chosen > 0 ? <CountBadge n={chosen} /> : <ChevronDownIcon className="text-muted-foreground" />}
      </PopoverTrigger>
      <PopoverContent ref={panel} align="start" aria-label={t(`filter.${group}`)} className="w-72 gap-0 overflow-hidden p-0">
        <div className="max-h-[min(24rem,60svh)] overflow-y-auto p-1.5 [scrollbar-width:thin]"><FilterOptions group={group} /></div>
        {chosen > 0 && <div className="border-t p-1.5"><Button variant="ghost" size="sm" className="w-full" onClick={clear}>{t("clearOne")}</Button></div>}
      </PopoverContent>
    </Popover>
  );
}

function FilterSheet() {
  const t = useT("cards");
  const { list: { filters }, filter, totals } = useScreen();
  const panel = useRef<HTMLDivElement>(null);
  const chosen = FilterGroup.options.reduce((sum, group) => sum + countOf(group, filters), 0);
  const clear = () => {
    panel.current?.focus();
    filter(() => cleared(LISTS));
  };
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" className={cn(SOLID, "md:hidden")} />}><SlidersHorizontalIcon />{t("filters")}<CountBadge n={chosen} /></SheetTrigger>
      <SheetContent ref={panel} side="bottom" showCloseButton={false} className="max-h-[85svh] gap-0 rounded-t-xl">
        <SheetHeader className="min-h-15 flex-row items-center justify-between border-b py-2">
          <SheetTitle>{t("filters")}</SheetTitle>
          {chosen > 0 && <Button variant="ghost" size="sm" onClick={clear}>{t("clearAll")}</Button>}
        </SheetHeader>
        <div className="min-h-0 flex-1 divide-y overflow-y-auto px-4">{FilterGroup.options.map((group, i) => <SheetGroup key={group} group={group} first={i === 0} />)}</div>
        <SheetFooter className="border-t"><SheetClose render={<Button size="lg" />}>{t("show", { n: totals?.summary.cards ?? 0 })}</SheetClose></SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function SheetGroup({ group, first }: { group: Group; first: boolean }) {
  const t = useT("cards");
  const chosen = countOf(group, useScreen().list.filters);
  const [open, setOpen] = useState(first || chosen > 0);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="group">
      <summary className="flex h-12 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        {t(`filter.${group}`)}
        <CountBadge n={chosen} />
        <ChevronDownIcon className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      {open && <div className="-mx-2 pb-3"><FilterOptions group={group} /></div>}
    </details>
  );
}

/** What is chosen, one by one. A press takes it away, and the keyboard goes to the one that takes its place. */
function Chips({ toSearch }: { toSearch: () => void }) {
  const t = useT("cards");
  const { labelOf } = useLabels();
  const { list: { filters }, totals, filter } = useScreen();
  const row = useRef<HTMLUListElement>(null);
  const chips = valuesOf(filters).flatMap(({ filter: name, value }) => (name === "query" ? [] : [{ name, value, label: totals && labelOf(name, value, totals.names) }]));
  if (chips.length === 0) return null;
  const remove = (at: number) => {
    const { name, value } = chips[at]!;
    flushSync(() => filter((now) => toggled(now, name, value)));
    const next = row.current?.children[at]?.querySelector("button");
    if (next) next.focus();
    else toSearch();
  };
  return (
    <ul ref={row} aria-label={t("filters")} className="flex flex-wrap items-center gap-1.5">
      {chips.map(({ name, value, label }, i) => (
        <li key={`${name} ${value}`} className="max-w-full min-w-0">
          {label ? (
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label={t("remove", { name: label.text })}
              title={t("remove", { name: label.text })}
              className="flex h-7 max-w-full items-center gap-1.5 rounded-full border bg-card pr-2 pl-2.5 text-xs outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {label.mark}
              <span className="truncate">{label.shown ?? label.text}</span>
              <XIcon className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          ) : <Bone className="h-7 w-28 rounded-full" />}
        </li>
      ))}
      <li><Button variant="ghost" size="sm" onClick={() => { filter(() => cleared(EVERY)); toSearch(); }}>{t("clearAll")}</Button></li>
    </ul>
  );
}
