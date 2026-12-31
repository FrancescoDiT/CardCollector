"use client";
import { memo, useId } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { FormField, PickOne } from "@/components/app/fields.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Switch } from "@/components/ui/switch";
import { ImportField, ImportSeparator } from "@/contracts/imports.ts";
import { ArrivalKind } from "@/contracts/values.ts";
import { DayField, dayProblem } from "@/features/copies/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import type { Columns, Draft, Keeper } from "./keeper.ts";

const FIELDS = ["none", ...ImportField.options] as const;
type Fields = Draft["columns"][number]["field"][];

/** A field belongs to one column only, so the one that had it loses it. */
const withField = (fields: Fields, column: number, field: Fields[number]): Fields =>
  fields.map((was, i) => (i === column ? field : was === field ? null : was));

/** How the file is read: what each column is, and what to use where a row says nothing. `wish` is what was just chosen, `old` when the text in the box is another one. */
export const ColumnsPanel = memo(function ColumnsPanel({ draft, wish, old, onChange }: { draft: Draft; wish: Columns | null; old: boolean; onChange: Keeper["setColumns"] }) {
  const t = useT("importFile");
  const words = useT("common");
  const id = useId();
  const { today, settings } = useFrame();
  const separator = wish?.separator ?? draft.separator;
  const header = wish?.header ?? draft.header;
  const fields = wish?.fields ?? draft.columns.map(({ field }) => field);
  const day = wish?.day ?? draft.day;
  const change = (some: Partial<Columns>) => onChange(some, dayProblem(some.day ?? day, today) === null);
  const options = FIELDS.map((value) => ({ value, label: t(`field.${value}`) }));
  return (
    <Panel title={t("columns.title")} description={t("columns.hint")}>
      <div data-old={old || undefined} className="later">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">{t("columns.split")}</span>
            <Segmented
              label={t("columns.split")}
              value={separator}
              onChange={(next) => { if (next !== separator) change({ separator: next, header: null, fields: null }); }}
              options={ImportSeparator.options.map((value) => ({ value, label: t(`separator.${value}`) }))}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            {/* The columns keep their fields, unless they still have to be recognised. */}
            <Switch checked={header} onCheckedChange={(next) => change({ header: next, fields: fields.some(Boolean) ? fields : null })} />
            {t("columns.header")}
          </label>
        </div>

        <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-4">
          {draft.columns.map(({ title, values }, i) => {
            const field = fields[i] ?? null;
            const name = title || t("columns.nth", { n: String(i + 1) });
            return (
              <li key={i} className="min-w-0">
                <label htmlFor={`${id}-${i}`} className="block">
                  <span className="sr-only">{t("columns.choose", { column: name })}</span>
                  <span aria-hidden className={cn("block truncate text-sm font-medium", !field && "text-muted-foreground")}>{name}</span>
                </label>
                <p className="mb-1.5 truncate text-xs text-muted-foreground">{values[0] ?? t("columns.empty")}</p>
                <PickOne id={`${id}-${i}`} value={field ?? "none"} options={options} onChange={(next) => change({ fields: withField(fields, i, next === "none" ? null : next) })} />
              </li>
            );
          })}
        </ul>
        {draft.counts === null && <p role="alert" className="mt-4 text-sm text-negative">{t("columns.need")}</p>}
        {fields.includes("price") && <p className="mt-4 text-xs text-muted-foreground">{t("columns.currency", { currency: draft.currency })}</p>}

        <fieldset className="mt-5 min-w-0 border-t pt-4">
          <legend className="sr-only">{t("usual.title")}</legend>
          <p aria-hidden className="text-sm font-medium">{t("usual.title")}</p>
          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-4">
            <FormField label={t("field.date")}>
              <DayField label={t("field.date")} day={day === today ? null : day} onChange={(next) => change({ day: next ?? today })} />
            </FormField>
            <FormField label={t("field.kind")}>
              <Segmented
                wrap
                label={t("field.kind")}
                value={wish?.kind ?? draft.kind}
                onChange={(kind) => change({ kind })}
                options={ArrivalKind.options.map((value) => ({ value, label: words(`kind.${value}`) }))}
              />
            </FormField>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {t("usual.rest", { language: words(`language.${settings.defaultCardLang}`), condition: words(`condition.${settings.defaultCondition}`) })}
          </p>
        </fieldset>
      </div>
    </Panel>
  );
});
