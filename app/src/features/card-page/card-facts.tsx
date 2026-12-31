"use client";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import { SetMark } from "@/components/cards/set-picture.tsx";
import type { head } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { cardPage } from "@/i18n/en/card-page.ts";
import { TEXTS } from "@/i18n/texts.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

type Card = OutputOf<typeof head>;
type FactName = keyof typeof cardPage.fact;
type Fact = [name: FactName, value: ReactNode];

const FACTS = "grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border bg-card p-(--space-pad) text-card-foreground sm:grid-cols-3 xl:grid-cols-4";
const wide = (name: FactName | null) => cn("min-w-0", name === "set" && "col-span-2");

export function CardFacts({ card }: { card: Card }) {
  const t = useT("cardPage.fact");
  return (
    <dl className={FACTS}>
      {useFacts(card).map(([name, value]) => (
        <div key={name} className={wide(name)}>
          <dt className="text-xs text-muted-foreground">{t(name)}</dt>
          <dd className="mt-0.5 text-sm font-medium break-words tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Every card has the first four. The others are of the game, so their names are on the way too. */
export function FactsBones() {
  const t = useT("cardPage.fact");
  return (
    <dl aria-hidden className={FACTS}>
      {(["set", "number", "rarity", "type", null, null, null] as const).map((name, i) => (
        <div key={i} className={wide(name)}>
          <dt className="text-xs text-muted-foreground">{name ? t(name) : <WordBone chars={9} />}</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 text-sm">{name === "set" && <Bone className="size-4" />}<span><WordBone chars={name === "set" ? 20 : 11} /></span></dd>
        </div>
      ))}
    </dl>
  );
}

function useFacts({ printing: { set, code, rarity }, facts, artist }: Card): Fact[] {
  const { attribute, energy, stage } = TEXTS[useLanguage()].cardPage;
  /** A word of the source in the language of the page, or as it is when nobody has translated it. */
  const said = (words: Readonly<Record<string, string>>, word: string) => (Object.hasOwn(words, word) ? words[word]! : word);
  const both = (one: string | null, other: string | null) => one !== null && other !== null && `${one} / ${other}`;

  const own: [FactName, ReactNode | false | null][] = [];
  if (facts.game === "pokemon") {
    own.push(["stage", facts.stage && said(stage, facts.stage)], ["hp", facts.hp], ["energies", facts.energies.map((one) => said(energy, one)).join(", ")]);
    if (!facts.stage) own.push(["type", facts.type?.replace("Pokemon", "Pokémon")]);
  } else if (facts.game === "magic") {
    own.push(["type", facts.type?.replaceAll(" — ", " · ")], ["mana", facts.manaCost && <ManaCost cost={facts.manaCost} />], ["power", both(facts.power, facts.toughness)]);
  } else {
    own.push(["type", [facts.type, facts.race].filter(Boolean).join(" · ")], ["attribute", facts.attribute && said(attribute, facts.attribute)]);
    if (facts.level) own.push([facts.level.kind, facts.level.value]);
    own.push(facts.defence === null ? ["attack", facts.attack] : ["attackDefence", both(facts.attack, facts.defence)]);
  }
  const all: [FactName, ReactNode | false | null][] = [
    ["set", <SetLink key="set" set={set} />],
    ["number", code],
    ["rarity", rarity?.name],
    ...own,
    ["artist", artist],
  ];
  // A level of zero is a value too.
  return all.filter(([, value]) => value !== null && value !== undefined && value !== false && value !== "");
}

const SET = "inline-flex max-w-full items-center gap-1.5";

function SetLink({ set }: { set: Card["printing"]["set"] }) {
  const content = <><SetMark set={set} className="size-4" /><span className="truncate" title={set.name.text}><Name of={set.name} /></span></>;
  return (
    <AppLink
      prefetch={false}
      href={`/sets/${set.setId}`}
      className={cn(SET, "rounded-sm underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50")}
    >
      {content}
    </AppLink>
  );
}

/** "{2}{R}{R}" as one small round mark for each symbol. */
function ManaCost({ cost }: { cost: string }) {
  const symbols = [...cost.matchAll(/\{([^}]+)\}/g)].map(([, symbol]) => symbol!);
  return (
    <span role="img" aria-label={symbols.join(" ")} className="flex flex-wrap gap-1">
      {symbols.map((symbol, i) => (
        <span key={i} className="flex h-5 min-w-5 items-center justify-center rounded-full border border-foreground/30 bg-muted px-1 text-[11px] font-semibold">{symbol}</span>
      ))}
    </span>
  );
}
