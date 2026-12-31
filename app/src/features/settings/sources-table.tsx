"use client";
import { CircleCheckIcon, CircleDashedIcon, TriangleAlertIcon } from "lucide-react";
import { WordBone } from "@/components/app/bones.tsx";
import { MomentText } from "@/components/app/moment.tsx";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OutputOf } from "@/contracts/core.ts";
import { SourceCode, type sources } from "@/contracts/health.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";

type Known = OutputOf<typeof sources>;
type State = Known["sources"][number]["state"];

const NAMES = { cardmarket: "Cardmarket", scryfall: "Scryfall", tcgdex: "TCGdex", ygoprodeck: "YGOPRODeck" };
const ICONS = {
  ok: <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-positive" />,
  problem: <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-negative" />,
  never: <CircleDashedIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />,
};

/** Where cards and prices come from. What each source gives never changes, so it is there at once. Without `known`, its state and its last update are still on their way. */
export function SourcesTable({ known }: { known?: Known }) {
  const t = useT("settings.source");
  return (
    <>
      <p className="mt-1 mb-3 max-w-prose text-xs text-muted-foreground"><Explained known={known} /></p>
      {/* Not `Table`: where it is wider than the page it has to be scrolled with the keyboard too. On a phone each source is a small block instead. */}
      <div role="region" aria-label={t("title")} tabIndex={0} className="overflow-x-auto rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <table className="w-full text-sm max-sm:block sm:min-w-[46rem]">
          <TableHeader className="max-sm:sr-only">
            <TableRow className="hover:bg-transparent">
              {(["name", "state", "last", "gives", "when"] as const).map((column) => <TableHead key={column} className="h-8 text-xs text-muted-foreground first:pl-0 last:pr-0">{t(column)}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody className="max-sm:block">
            {SourceCode.options.map((code) => {
              const source = known?.sources.find((one) => one.source === code);
              return (
                <TableRow key={code} className="hover:bg-transparent *:align-top *:whitespace-normal max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:gap-x-3 max-sm:gap-y-0.5 max-sm:py-3 max-sm:*:p-0 sm:*:py-2.5">
                  <TableCell className="pl-0 font-medium">{NAMES[code]}</TableCell>
                  <TableCell className="sm:w-56 sm:max-w-56">{source ? <StateText state={source.state} /> : <WordBone chars={11} />}</TableCell>
                  <TableCell className="tabular-nums max-sm:order-last max-sm:col-span-2 max-sm:text-muted-foreground sm:whitespace-nowrap!">{!source ? <WordBone chars={15} /> : source.lastGood ? <MomentText value={source.lastGood} /> : t("noUpdate")}</TableCell>
                  <TableCell className="max-sm:col-span-2 sm:max-w-56">{t(`${code}.gives`)}</TableCell>
                  <TableCell className="text-muted-foreground max-sm:col-span-2 sm:max-w-56 sm:pr-0">{t(`${code}.when`)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </table>
      </div>
    </>
  );
}

function StateText({ state }: { state: State }) {
  const t = useT("settings.source");
  return (
    <>
      <span className="flex items-center gap-1.5">{ICONS[state]}<span className={state === "problem" ? "font-medium" : undefined}>{t(state)}</span></span>
      {state !== "ok" && <span className="mt-0.5 block text-xs text-muted-foreground">{t(state === "problem" ? "problemText" : "neverText")}</span>}
    </>
  );
}

/** Stands for the day in the sentence. No text has it. */
const HOLE = "\u0000";
function Explained({ known }: { known?: Known }) {
  const t = useT("settings.source");
  const { dayLong } = useFormat();
  if (known) return known.pricesSince ? t("explain", { date: dayLong(known.pricesSince) }) : t("explainNever");
  const [before, after] = t("explain", { date: HOLE }).split(HOLE);
  return <>{before}<WordBone chars={15} />{after}</>;
}
