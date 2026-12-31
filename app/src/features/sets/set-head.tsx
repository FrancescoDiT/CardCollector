"use client";
import { CalendarClockIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { PageHeader } from "@/components/app/panel.tsx";
import { SetLogo } from "@/components/cards/set-picture.tsx";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { OutputOf } from "@/contracts/core.ts";
import type { one, remind } from "@/contracts/sets.ts";
import { CoverSwatch } from "@/features/collections/index.ts";
import type { sets } from "@/i18n/en/sets.ts";
import { TEXTS } from "@/i18n/texts.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { useRelease } from "@/components/cards/use-release.ts";
import { ReminderButton } from "./reminder-button.tsx";

export type SetFacts = OutputOf<typeof one>;
type FactName = Exclude<keyof typeof sets.fact, "cardsPrinted" | "cardsSoFar">;

const FACTS = "flex flex-wrap gap-x-8 gap-y-3 text-sm";
const LOGO = "h-14 w-40 sm:h-16";

/** What the set is, without its cards. */
export function SetHead({ set, onRemind }: { set: SetFacts; onRemind: Action<typeof remind> }) {
  const t = useT("sets");
  const words = useT("common");
  const language = useLanguage();
  const { isOut, isNew } = useRelease(set.releasedOn);
  const noItalian = language === "it" && set.name.lang !== "it" && set.otherName === null;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><Name of={set.name} />{isNew && <Badge className="tracking-normal">{t("new")}</Badge>}</span>}
        description={set.otherName ? <Name of={set.otherName} /> : noItalian && words("nameMissing")}
      >
        {!isOut && <ReminderButton set={set} onRemind={onRemind} />}
        {(set.logo || set.symbol) && <SetLogo set={set} className={`${LOGO} object-left lg:object-right`} />}
      </PageHeader>
      <Facts set={set} />
    </div>
  );
}

function Facts({ set: { game, code, releasedOn, progress: { places }, printedTotal, series, type, collections } }: { set: SetFacts }) {
  const t = useT("sets");
  const words = useT("common.game");
  const types: Readonly<Record<string, string>> = TEXTS[useLanguage()].sets.type;
  const { integer, dayLong } = useFormat();
  const { isOut, when } = useRelease(releasedOn);
  const n = integer(places);
  const facts: [FactName, ReactNode][] = [
    ["game", <span key="game" className="flex items-center gap-1.5"><GameMark game={game} className="size-3.5" />{words(game)}</span>],
    ["code", code],
    ["release", releasedOn ? <>{dayLong(releasedOn)}{!isOut && <span className="block text-xs font-normal text-muted-foreground">{when}</span>}</> : t("noDate")],
    ["cards", printedTotal && printedTotal < places ? t("fact.cardsPrinted", { n, printed: integer(printedTotal) }) : isOut || places === 0 ? t("cards", { n: places }) : t("fact.cardsSoFar", { n })],
    ["series", series],
    ["type", type && (Object.hasOwn(types, type) ? types[type] : type.replaceAll("_", " "))],
    ["collections", collections.length > 0 && <Collections key="collections" all={collections} />],
  ];
  return (
    <dl className={FACTS}>
      {facts.map(([name, value]) => value && (
        <div key={name} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{t(`fact.${name}`)}</dt>
          <dd className="mt-0.5 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The collections that complete the set. A wish added from this page goes to the only one. */
const Collections = ({ all }: { all: SetFacts["collections"] }) => (
  <span className="flex flex-wrap gap-x-4 gap-y-1">
    {all.map(({ collectionId, name, hue }) => (
      <AppLink key={collectionId} prefetch={false} href={`/collections/${collectionId}`} className="flex min-w-0 items-center gap-1.5 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
        <CoverSwatch hue={hue} className="h-4 w-3 border-l-[3px]" /><span className="truncate">{name}</span>
      </AppLink>
    ))}
  </span>
);

/** In place of the cards, for a set that has none in the catalogue yet. */
export function NotListed({ releasedOn }: { releasedOn: string | null }) {
  const t = useT("sets.notListed");
  const { isOut, day } = useRelease(releasedOn);
  return (
    <Empty className="border py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><CalendarClockIcon /></EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{!isOut && day ? t("coming", { date: day }) : t("text")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function HeadBones() {
  const t = useT("sets.fact");
  const italian = useLanguage() === "it"; // only then almost every set has a second line, its English name
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <PageHeader title={<WordBone chars={16} />} description={italian && <WordBone chars={20} />}><Bone className={LOGO} /></PageHeader>
      <dl aria-hidden className={FACTS}>
        {([["game", 9], ["code", 4], ["release", 16], ["cards", 14]] as const).map(([name, chars]) => (
          <div key={name}>
            <dt className="text-xs text-muted-foreground">{t(name)}</dt>
            <dd className="mt-0.5"><WordBone chars={chars} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
