"use client";
import { Failed } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardSearch, type Found } from "@/components/cards/card-search.tsx";
import { Button } from "@/components/ui/button";
import { form, type add } from "@/contracts/copies.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import type { Card } from "./card-head.tsx";
import { CopyForm } from "./copy-form.tsx";
import { useKept } from "./kept.ts";

/** A card that was chosen. One that comes from the address has only its number until the server answers. */
export type Chosen = { printingId: string; found: Found | null };
type Doors = { onChoose: (chosen: Chosen | null) => void; onAdd: Action<typeof add> };

/** The search, and in its place the form of the card that was found. */
export function SearchPanel({ chosen, ...doors }: Doors & { chosen: Chosen | null }) {
  return chosen ? <ChosenCard key={chosen.printingId} chosen={chosen} {...doors} /> : <Search {...doors} />;
}

function Search({ onChoose, gone = false }: Pick<Doors, "onChoose"> & { gone?: boolean }) {
  const t = useT("copies");
  return (
    <Panel title={t("search")} description={<>{t("searchHint")} <span className="pointer-coarse:hidden">{t("searchKeys")}</span></>}>
      {gone && <p role="alert" className="mb-4 rounded-lg bg-muted p-3 text-sm">{t("cardGone")}</p>}
      <CardSearch onChoose={(found) => onChoose({ printingId: found.printingId, found })} className="max-h-[26rem]" />
    </Panel>
  );
}

function ChosenCard({ chosen: { printingId, found }, onChoose, onAdd }: Doors & { chosen: Chosen }) {
  const t = useT("copies.form");
  const { day } = useKept();
  const { data, error, again } = useLive(form, { printingId });
  // An address that is not a number is a card that does not exist, like a number that nobody has.
  if (error?.code === "notFound" || error?.code === "invalidInput") return <Search gone onChoose={onChoose} />;
  const card: Card | null = data ?? (found && { printing: found, otherName: found.otherName, owned: found.copies });
  return (
    <Panel title={t("title", { n: 2 })} action={<Button variant="ghost" size="sm" onClick={() => onChoose(null)}>{t("change")}</Button>}>
      {error && !data ? <Failed code={error.code} again={again} /> : <CopyForm card={card} data={data} day={day} onAdd={onAdd} onAdded={() => onChoose(null)} />}
    </Panel>
  );
}
