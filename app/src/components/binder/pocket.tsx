"use client";
// What is in each pocket of a page: a card, the place of a missing one, the place of a card of another game, or nothing.
import { MinusIcon, PlusIcon } from "lucide-react";
import { memo, type ReactNode } from "react";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { numberOf } from "@/components/cards/code-line.tsx";
import type { Language } from "@/i18n/texts.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { CardPocket, MissingPocket, Pocket } from "./pockets.ts";

/** The answer of a change, or nothing when the press has only opened a window. */
export type Sent = Promise<{ ok: boolean } | void>;
/** What can be done with a pocket. The functions stay the same ones, so a page that turns is not drawn again. */
export type PocketActions = {
  onAdd?: () => void;
  onFill?: (pocket: MissingPocket) => Sent;
  onTakeOut?: (pocket: CardPocket, button: HTMLElement) => Sent;
};

const SLEEVE = "flex aspect-[63/88] w-full items-center justify-center rounded-md border";
const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/60";
/** The page of a card is asked for when its link is pressed. Fifty links that ask for it before would keep the connections that the pictures need. */
const LINK = { prefetch: false } as const;

/** The lines under a card. Without children they are empty, so the rows stay aligned. */
function PocketLines({ name, children }: { name?: ReactNode; children?: ReactNode }) {
  const { settings: { cardInfo } } = useFrame();
  if (cardInfo === "art") return null;
  return (
    <span aria-hidden={!name && !children ? true : undefined} className="mt-1 block">
      {cardInfo === "full" && <span className="block h-4 truncate text-[11px] leading-4 font-medium sm:text-xs sm:leading-4">{name}</span>}
      <span className="collector-line flex h-4 items-center justify-between gap-1 text-[11px] sm:text-xs">{children}</span>
    </span>
  );
}

/** A pocket that nobody has read yet. */
export function PocketBones() {
  return (
    <>
      <CardBone />
      <PocketLines name={<Bone className="mt-0.5 h-2.5 w-3/4" />}><Bone className="h-2.5 w-1/4 max-sm:hidden" /><Bone className="h-2.5 w-2/5" /></PocketLines>
    </>
  );
}

/** Not drawn again while a card in hand passes over it: only the ring around it changes. */
export const PocketView = memo(function PocketView({ pocket, onAdd, onFill, onTakeOut }: { pocket: Pocket | null | undefined } & PocketActions) {
  if (pocket === undefined) return <PocketBones />;
  if (pocket === null) return onAdd ? <AddButton onAdd={onAdd} /> : <><span aria-hidden className={cn(SLEEVE, "bg-muted/40")} /><PocketLines /></>;
  if (pocket.kind === "missing") return <Missing pocket={pocket} onFill={onFill} />;
  if (pocket.kind === "card") return onTakeOut ? <Taken pocket={pocket} onTakeOut={onTakeOut} /> : <Card pocket={pocket} />;
  return <Hidden game={pocket.game} />;
});

function AddButton({ onAdd }: { onAdd: () => void }) {
  const t = useT("binder");
  return (
    <>
      <button
        type="button"
        onClick={onAdd}
        aria-label={t("add")}
        title={t("add")}
        className={cn(SLEEVE, FOCUS, "border-dashed border-muted-foreground/50 text-muted-foreground hover:border-foreground/50 hover:text-foreground")}
      >
        <PlusIcon className="size-5" />
      </button>
      <PocketLines />
    </>
  );
}

function Hidden({ game }: { game: CardPocket["printing"]["game"] }) {
  const t = useT("binder");
  const games = useT("common.game");
  const label = t("hidden", { game: games(game) });
  return (
    <>
      <span role="img" aria-label={label} title={label} className={cn(SLEEVE, "bg-muted/40")}><GameMark game={game} className="size-5 opacity-50" /></span>
      <PocketLines />
    </>
  );
}

// ---------- a card ----------

/** What to write on a card, when another pocket has the same picture. A code of Yu-Gi-Oh! already starts with the one of its set. */
function labelOf({ printing, version, tells }: CardPocket, language: Language) {
  const { game, set, rarity } = printing;
  const words = { set: set.code ?? set.name.text, number: numberOf(printing), rarity: rarity?.name, version: versionWords(version, language) };
  const twice = game === "yugioh" && tells.includes("number");
  return tells.filter((tell) => !(twice && tell === "set")).map((tell) => words[tell]).filter(Boolean).join(" · ");
}

const Label = ({ children }: { children: string }) => (
  <span className="absolute top-1.5 left-1.5 max-w-[75%] truncate rounded-full bg-card/90 px-1.5 text-[11px] leading-5 font-semibold">{children}</span>
);

function Card({ pocket }: { pocket: CardPocket }) {
  const { printing, version, copies, price } = pocket;
  const label = labelOf(pocket, useLanguage());
  return (
    <AppLink {...LINK} href={`/cards/${printing.printingId}`} title={printing.name.text} className={cn("block rounded-md", FOCUS)}>
      <span className="relative block">
        <CardHover shiny={version.finish !== "normal" || (printing.rarity?.tier ?? 1) >= 4}><CardArt card={printing} /></CardHover>
        <Copies n={copies} />
        {label && <Label>{label}</Label>}
      </span>
      <PocketLines name={<Name of={printing.name} />}>
        <span className={cn("hidden sm:block", price === null ? "shrink-0" : "truncate")}>{numberOf(printing)}</span>
        <Price value={price} className={price === null ? "truncate" : "text-foreground"} />
      </PocketLines>
    </AppLink>
  );
}

/** Number of copies in a pocket, from two up. */
function Copies({ n }: { n: number }) {
  const t = useT("binder");
  const { integer } = useFormat();
  if (n < 2) return null;
  return (
    <span
      role="img"
      aria-label={t("copies", { n: integer(n) })}
      className="absolute -top-1.5 -right-1.5 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-card bg-foreground px-1.5 text-xs font-semibold text-background tabular-nums"
    >
      {integer(n)}
    </span>
  );
}

/** A card with the button that takes it out. It is off until the pages have their new content. */
function Taken({ pocket, onTakeOut }: { pocket: CardPocket; onTakeOut: NonNullable<PocketActions["onTakeOut"]> }) {
  const t = useT("binder");
  const [takeOut, off] = useOnce((button: HTMLElement) => onTakeOut(pocket, button), useBlock());
  const label = t(pocket.copies > 1 ? "takeSome" : "takeOne", { name: pocket.printing.name.text });
  return (
    <div className="group/pocket relative">
      <Card pocket={pocket} />
      {/* Low and in the middle: near the sides a click would turn the page. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[63/88] items-end justify-center pb-[6%]">
        <button
          type="button"
          onClick={(event) => void takeOut(event.currentTarget)}
          aria-label={label}
          title={label}
          aria-disabled={off || undefined}
          className={cn(
            FOCUS,
            "pointer-events-auto relative flex h-7 items-center justify-center gap-1 rounded-full border bg-card/95 px-2 text-xs font-medium text-foreground opacity-0 shadow-sm transition-opacity after:absolute after:-inset-1.5 max-sm:size-6 max-sm:px-0 group-hover/pocket:opacity-100 group-data-holding/binder:invisible hover:bg-muted focus-visible:opacity-100 pointer-coarse:opacity-100",
          )}
        >
          <MinusIcon className="size-3.5" />
          <span className="max-sm:sr-only">{t("take")}</span>
        </button>
      </div>
    </div>
  );
}

// ---------- the place of a missing card ----------

const PLACE = cn("group/dimmed relative block w-full rounded-md", FOCUS);

/** What tells the place from the others. */
const codeOf = ({ printing, mixed }: MissingPocket) => (mixed ? printing.code : numberOf(printing));

/** A faded card with its number. When a copy is free, a press puts it in. Otherwise it opens the page of the card. */
function Missing({ pocket, onFill }: { pocket: MissingPocket; onFill: PocketActions["onFill"] }) {
  const t = useT("binder");
  const { printing, elsewhere } = pocket;
  const name = printing.name.text;
  const number = [codeOf(pocket), pocket.rarityTells && printing.rarity?.name].filter(Boolean).join(" ");
  if (pocket.free && onFill) return <Fillable pocket={pocket} onFill={onFill} label={t("missingFree", { number, name })} />;
  const label = elsewhere ? t("missingInside", { number, name, collection: elsewhere }) : t("missing", { number, name });
  return <AppLink {...LINK} href={`/cards/${printing.printingId}`} title={label} className={PLACE}><Place pocket={pocket} label={label} /></AppLink>;
}

function Fillable({ pocket, onFill, label }: { pocket: MissingPocket; onFill: NonNullable<PocketActions["onFill"]>; label: string }) {
  const [fill, off] = useOnce(() => onFill(pocket), useBlock());
  return (
    <button type="button" onClick={() => void fill()} title={label} aria-disabled={off || undefined} className={cn(PLACE, "text-left")}>
      <Place pocket={pocket} label={label} fills />
    </button>
  );
}

/** What is seen is in pieces, so who does not see it hears the whole sentence. */
function Place({ pocket, label, fills = false }: { pocket: MissingPocket; label: string; fills?: boolean }) {
  const t = useT("binder");
  const { printing, rarityTells, elsewhere } = pocket;
  return (
    <>
      <span className="sr-only">{label}</span>
      <span aria-hidden className="block">
        <span className={cn(SLEEVE, "relative overflow-hidden border-dashed bg-muted/40", fills ? "border-primary" : "border-muted-foreground/50")}>
          <CardArt card={printing} dimmed className="h-full" />
          <span className="absolute bottom-[5%] flex max-w-[92%] flex-col items-center gap-0.5 text-[11px] leading-5 *:max-w-full *:truncate *:rounded-full *:bg-card/90 *:px-1.5 sm:text-xs sm:leading-5">
            {elsewhere && <span className="font-medium">{t("inside", { collection: elsewhere })}</span>}
            <span className="font-semibold tabular-nums">{codeOf(pocket)}</span>
          </span>
          {rarityTells && printing.rarity && <Label>{printing.rarity.name}</Label>}
        </span>
        {fills && (
          <span className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground">
            <PlusIcon className="size-3.5" />
          </span>
        )}
        <PocketLines name={<span className="text-muted-foreground"><Name of={printing.name} /></span>} />
      </span>
    </>
  );
}
