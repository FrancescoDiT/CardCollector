"use client";
import { ArrowLeftRightIcon, PackageOpenIcon } from "lucide-react";
import type { ReactNode } from "react";
import { EstimateTag, LeftOut, PricesNote, TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { FormField, Stepper } from "@/components/app/fields.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader, Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { useSave } from "@/components/app/use-save.ts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { OutputOf } from "@/contracts/core.ts";
import { SETTINGS } from "@/contracts/settings.ts";
import type { summary as contract } from "@/contracts/trades.ts";
import { useT } from "@/i18n/use-t.ts";
import { useAskedChoice } from "@/lib/address-choice.ts";
import type { Scope } from "@/lib/game.ts";
import type { Lang } from "./choices.ts";
import { ListBones } from "./duplicate-list.tsx";

type Summary = OutputOf<typeof contract>;

/** `tools` and `children` are blocks of the server. */
export function TradesScreen({ game, tools, children }: { game: Scope; tools: ReactNode; children: ReactNode }) {
  const t = useT("trades");
  return (
    <Page>
      <PageHeader title={<span className="flex items-center gap-3">{game && <GameMark game={game} className="size-6" />}{t("title")}</span>} description={t("rule")}>{tools}</PageHeader>
      {children}
      <PricesNote />
    </Page>
  );
}

const TOTALS = "flex flex-wrap gap-x-12 gap-y-4";
const CHOICES = "flex flex-wrap gap-x-8 gap-y-4 lg:ml-auto";

/** What can be traded, how many copies to keep and the languages. `lang` is the chosen one. */
export function SummaryPanel({ summary: { value, versions, blocked, languages }, lang }: { summary: Summary; lang: Lang }) {
  const t = useT("trades");
  const words = useT("common");
  return (
    <Panel>
      <div className="flex flex-wrap items-start gap-x-12 gap-y-5">
        <dl className={TOTALS}>
          <div>
            <dt className="text-xs text-muted-foreground">{t("copies")}</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{words("copies", { n: value.priced + value.unpriced })}</dd>
            <dd className="text-xs text-muted-foreground">{words("differentCards", { n: versions })}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{t("value")}</dt>
            <dd className="mt-0.5"><TotalAmount total={value} className="text-2xl font-semibold" /></dd>
            {value.priced > 0 && <dd className="mt-0.5"><EstimateTag /></dd>}
          </div>
        </dl>
        <div className={CHOICES}>
          <Keep />
          {languages.length > 1 && <Languages lang={lang} languages={languages} />}
        </div>
      </div>
      {(blocked > 0 || value.unpriced > 0) && (
        <div className="mt-4 flex flex-col gap-1 text-xs text-muted-foreground">
          {blocked > 0 && <p>{t("blocked", { n: blocked })}</p>}
          <LeftOut total={value} />
        </div>
      )}
    </Panel>
  );
}

function Keep() {
  const t = useT("trades");
  const { settings: { keepCopies } } = useFrame();
  const save = useSave();
  const { minValue, maxValue } = SETTINGS.keepCopies.schema;
  return (
    <FormField id="keep-copies" label={t("keep")}>
      {/* An emptied field is not a number to save, and it goes back. */}
      <Stepper id="keep-copies" min={minValue!} max={maxValue!} value={keepCopies} onChange={(next) => { if (next > 0 && next !== keepCopies) void save({ keepCopies: next as typeof keepCopies }); }} labels={{ less: t("keepLess"), more: t("keepMore") }} />
    </FormField>
  );
}

function Languages({ lang, languages }: { lang: Lang; languages: Summary["languages"] }) {
  const t = useT("trades");
  const words = useT("common.language");
  const [value, choose] = useAskedChoice("lang", lang, null);
  return (
    <FormField label={t("lang")}>
      <Segmented wrap label={t("lang")} value={value} onChange={choose} options={[{ value: null, label: t("everyLang") }, ...languages.map((one) => ({ value: one, label: words(one) }))]} />
    </FormField>
  );
}

/** Nothing to offer. `allOut` when the person left out what there was. */
export function NoDuplicates({ allOut }: { allOut: boolean }) {
  const t = useT("trades.none");
  const { settings: { keepCopies } } = useFrame();
  return (
    <Empty className="min-h-[35vh] border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><ArrowLeftRightIcon /></EmptyMedia>
        <EmptyTitle>{t("duplicates")}</EmptyTitle>
        <EmptyDescription>{allOut ? t("allOut") : t("duplicatesText", { n: keepCopies })}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** No copies at all, or none of the chosen game. */
export function NoCards({ game, elsewhere }: { game: Scope; elsewhere: boolean }) {
  const t = useT("trades.none");
  const words = useT("common");
  const { choose } = useGameChoice();
  return (
    <Empty className="min-h-[45vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><PackageOpenIcon /></EmptyMedia>
        <EmptyTitle>{game && elsewhere ? t("cardsOf", { game: words(`game.${game}`) }) : t("cards")}</EmptyTitle>
        <EmptyDescription>{t("cardsText")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        <AppLink href="/cards/add" className={buttonVariants()}>{words("action.add")}</AppLink>
        {game && elsewhere && <Button variant="outline" onClick={() => choose(null)}>{words("game.showAll")}</Button>}
      </EmptyContent>
    </Empty>
  );
}

/** The two panels before the first answer. */
export function TradesBones() {
  const t = useT("trades");
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Panel>
        <div className="flex flex-wrap items-start gap-x-12 gap-y-5">
          <div className={TOTALS}>
            <div>
              <p className="text-xs text-muted-foreground">{t("copies")}</p>
              <p className="mt-0.5 text-2xl"><WordBone chars={8} /></p>
              <p className="text-xs"><WordBone chars={14} /></p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("value")}</p>
              <p className="mt-0.5 text-2xl"><WordBone chars={7} /></p>
              <p className="mt-0.5 flex h-6 items-center"><Bone className="h-5 w-16 rounded-full" /></p>
            </div>
          </div>
          <div className={CHOICES}>
            <FormField label={t("keep")}><Bone className="h-8 w-32 rounded-lg" /></FormField>
            <FormField label={t("lang")}><Bone className="h-8 w-64 max-w-full rounded-lg" /></FormField>
          </div>
        </div>
      </Panel>
      <ListBones />
    </div>
  );
}
