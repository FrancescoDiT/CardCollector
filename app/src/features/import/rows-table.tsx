"use client";
import { CheckIcon, CircleHelpIcon, SearchXIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { memo, useId, useState, type ReactNode } from "react";
import { useMoney } from "@/components/app/amount.tsx";
import { PickOne } from "@/components/app/fields.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { LangTag } from "@/components/cards/card-tile.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ImportField } from "@/contracts/imports.ts";
import { Quantity } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { amountText } from "@/lib/typed-money.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Keeper, Row } from "./keeper.ts";

type Field = (typeof ImportField.options)[number];
const STATES: Record<Row["state"], { icon: LucideIcon; tone: string }> = {
  ready: { icon: CheckIcon, tone: "text-positive" },
  choose: { icon: CircleHelpIcon, tone: "text-foreground" },
  missing: { icon: SearchXIcon, tone: "text-negative" },
  bad: { icon: TriangleAlertIcon, tone: "text-negative" },
};
const NOTE = "mt-1 text-xs text-muted-foreground";

/** The columns, over the rows or over their placeholder. Each page of rows is a `tbody`. */
export function RowsFrame({ children }: { children: ReactNode }) {
  const t = useT("importFile");
  return (
    <div className="-mx-2">
      <Table className="[&>tbody:last-child>tr:last-child]:border-0">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10 text-xs text-muted-foreground">{t("column.line")}</TableHead>
            <TableHead className="text-xs text-muted-foreground max-sm:hidden">{t("column.state")}</TableHead>
            <TableHead className="text-xs text-muted-foreground">{t("column.card")}</TableHead>
            <TableHead className="text-right text-xs text-muted-foreground max-lg:hidden">{t("field.quantity")}</TableHead>
            <TableHead className="text-xs text-muted-foreground max-lg:hidden">{t("column.copy")}</TableHead>
            <TableHead className="text-right text-xs text-muted-foreground max-lg:hidden">{t("field.price")}</TableHead>
            <TableHead className="text-xs text-muted-foreground max-lg:hidden">{t("field.date")}</TableHead>
            <TableHead className="text-xs text-muted-foreground max-lg:hidden">{t("field.kind")}</TableHead>
          </TableRow>
        </TableHeader>
        {children}
      </Table>
    </div>
  );
}

function State({ state, className }: { state: Row["state"]; className?: string }) {
  const t = useT("importFile.state");
  const { icon: Icon, tone } = STATES[state];
  return <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", tone, className)}><Icon aria-hidden className="size-3.5 shrink-0" />{t(state)}</span>;
}

const textsOf = ({ cells }: Row) => Object.fromEntries(cells.map(({ field, text }) => [field, text])) as Partial<Record<Field, string>>;
const saidOf = (row: Row, fields: readonly Field[]) => fields.map((field) => textsOf(row)[field]).filter(Boolean);

/** One row of the file. `onChoose` is missing once the file was imported. */
export const RowLine = memo(function RowLine({ row, onChoose }: { row: Row; onChoose?: Keeper["choose"] }) {
  const words = useT("common");
  const language = useLanguage();
  const { dayMedium, integer } = useFormat();
  const { line, state, version, versions, paid, problems } = row;
  const money = useMoney(paid?.currency);
  /** The value that will be saved, or the text of the file when it cannot be. */
  const value = (fields: readonly Field[], node: ReactNode) =>
    problems.some(({ field }) => fields.includes(field)) ? <span className="text-negative">{saidOf(row, fields).join(" ")}</span> : node;
  const known = state !== "missing";
  const quantity = value(["quantity"], integer(row.quantity));
  const copy = (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      {value(["language"], <LangTag lang={row.lang} />)}
      {value(["condition"], <abbr title={words(`condition.${row.condition}`)} className="no-underline">{row.condition}</abbr>)}
      {value(["finish", "edition", "detail"], version && versions.length > 1 && <span className="text-muted-foreground">{versionWords(version, language)}</span>)}
    </span>
  );
  const price = value(["price"], paid && money.full(paid.amount));
  const day = value(["date"], dayMedium(row.day));
  const kind = value(["kind"], words(`kind.${row.kind}`));
  return (
    <TableRow>
      <TableCell className="align-top text-xs text-muted-foreground tabular-nums">{line}</TableCell>
      <TableCell className="align-top max-sm:hidden"><State state={state} /></TableCell>
      <TableCell className="w-full min-w-48 align-top whitespace-normal">
        <State state={state} className="mb-1 sm:hidden" />
        <CardOf row={row} />
        {known && (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs tabular-nums lg:hidden">
            <span>{quantity} ×</span>
            {copy}
            {price && <span>{price}</span>}
            <span>{day}</span>
            <span className="text-muted-foreground">{kind}</span>
          </p>
        )}
        <Reasons row={row} />
        {onChoose && row.doubt && <Picker line={line} doubt={row.doubt} chosen={row.printing?.printingId ?? null} onChoose={onChoose} />}
      </TableCell>
      <TableCell className="text-right align-top font-medium tabular-nums max-lg:hidden">{known && quantity}</TableCell>
      <TableCell className="align-top max-lg:hidden">{known && copy}</TableCell>
      <TableCell className="text-right align-top tabular-nums max-lg:hidden">{known && price}</TableCell>
      <TableCell className="align-top tabular-nums max-lg:hidden">{known && day}</TableCell>
      <TableCell className="align-top max-lg:hidden">{known && kind}</TableCell>
    </TableRow>
  );
});

/** The card that was found, or what the file says about it. */
function CardOf({ row }: { row: Row }) {
  const { printing } = row;
  if (!printing) {
    const { code, number } = textsOf(row);
    return <p className="text-sm font-medium wrap-anywhere">{[code ?? number, ...saidOf(row, ["name", "set"])].filter(Boolean).join(", ") || "?"}</p>;
  }
  return (
    <div className="flex items-start gap-3">
      <CardArt card={printing} size="small" className="w-9 shrink-0" />
      <div className="min-w-0">
        <p className="text-sm font-medium wrap-anywhere"><Name of={printing.name} /></p>
        <CodeLine card={printing}>{printing.rarity && <span>{printing.rarity.name}</span>}</CodeLine>
      </div>
    </div>
  );
}

/** Why the row stays out, or what is worth a look before it goes in. */
function Reasons({ row }: { row: Row }) {
  const t = useT("importFile");
  const language = useLanguage();
  const { dayMedium, integer } = useFormat();
  const { state, printing, doubt, problems, versions, foundBy, paid } = row;
  const texts = textsOf(row);
  if (state === "missing") return <p className={NOTE}>{t(saidOf(row, ["code", "number", "name"]).length > 0 ? "missing" : "missingAll")}</p>;
  const released = printing?.set.releasedOn;
  return (
    <>
      {doubt && !printing && <p className={NOTE}>{t(`doubt.${doubt.reason}`, { n: doubt.cards.length })}{doubt.others > 0 && ` ${t("doubt.others", { n: doubt.others })}`}</p>}
      {problems.length > 0 && (
        <ul className={NOTE}>
          {problems.map(({ field, problem }) => (
            <li key={field}>
              {t(`problem.${problem}`, {
                text: texts[field] ?? "", most: integer(Quantity.maxValue!), example: amountText("3.50", language), versions: versions.map((one) => versionWords(one, language)).join(", "),
              })}
            </li>
          ))}
        </ul>
      )}
      {foundBy === "name" && !doubt && <p className="mt-1 flex items-start gap-1.5 text-xs"><CircleHelpIcon aria-hidden className="mt-px size-3.5 shrink-0" />{t("note.byName")}</p>}
      {released && row.day < released && <p className={NOTE}>{t("note.released", { date: dayMedium(released) })}</p>}
      {texts.price && !paid && row.kind !== "purchase" && !problems.some(({ field }) => field === "price") && <p className={NOTE}>{t("note.noPrice", { text: texts.price })}</p>}
    </>
  );
}

function Picker({ line, doubt: { cards }, chosen, onChoose }: { line: number; doubt: NonNullable<Row["doubt"]>; chosen: string | null; onChoose: Keeper["choose"] }) {
  const t = useT("importFile.doubt");
  const noPrice = useT("common.price")("none");
  const { full } = useMoney();
  const id = useId();
  const [going, setGoing] = useState<{ card: string } | null>(null); // shown at once, until its answer
  const sameName = cards.every(({ name }) => name.text === cards[0]!.name.text);
  const twice = ({ name, code }: (typeof cards)[number]) => cards.filter((one) => one.code === code && one.name.text === name.text).length > 1;
  const label = (card: (typeof cards)[number]) =>
    [!sameName && card.name.text, card.code, (sameName || twice(card)) && card.rarity, card.price === null ? noPrice : full(card.price)].filter(Boolean).join(" · ");
  const pick = async (card: string) => {
    const choice = { card };
    setGoing(choice);
    const answer = await onChoose(line, card || null);
    if (answer && !answer.ok) sayRefused(answer.error);
    setGoing((now) => (now === choice ? null : now));
  };
  return (
    <div className="mt-2 w-0 min-w-full"> {/* a long choice does not make the column wider */}
      <div className="max-w-sm">
        <label htmlFor={id} className="sr-only">{t("label", { line: String(line) })}</label>
        <PickOne id={id} value={going?.card ?? chosen ?? ""} onChange={(card) => void pick(card)} options={[{ value: "", label: t("pick") }, ...cards.map((card) => ({ value: card.printingId, label: label(card) }))]} />
      </div>
    </div>
  );
}
