"use client";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardGrid } from "@/components/cards/card-grid.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Layout, RowProps } from "./checklist.tsx";

export const GRID: Layout = {
  Frame: ({ children }) => <CardGrid>{children}</CardGrid>,
  // The cards of every page are cells of the same grid, so there is no hole between two pages.
  Page: ({ old, children }) => <div data-old={old || undefined} className="contents *:transition-opacity *:duration-200 data-old:*:opacity-55">{children}</div>,
  Item: Tile,
  Bone: TileBone,
  Whole: ({ children }) => <div className="col-span-full">{children}</div>,
};

function Tile({ row, counted, heart }: RowProps) {
  const { printing, version, rarityTells, copies, value, lowest, otherVersion } = row;
  const t = useT("sets.list");
  const words = useT("common");
  const language = useLanguage();
  const { settings: { cardInfo } } = useFrame();
  const missing = copies === 0;
  const { name, rarity } = printing;
  const details = [counted === "chosen" ? printing.code : printing.number, (rarityTells || cardInfo === "full") && rarity?.name, counted === "version" && versionWords(version, language)].filter(Boolean);
  const price = missing ? lowest : value;
  return (
    <div className="relative min-w-0">
      <AppLink
        prefetch={false}
        href={`/cards/${printing.printingId}?variant=${version.variantId}`}
        className="block rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
      >
        {/* The picture of a missing card is pale on purpose, so what it says is written under it. */}
        {missing ? <div aria-hidden><CardArt card={printing} dimmed /></div> : <CardHover shiny={version.finish !== "normal" || (rarity?.tier ?? 1) >= 4}><CardArt card={printing} /></CardHover>}
        <div className="mt-2 min-w-0">
          {cardInfo !== "art" && <p className={cn("truncate text-sm font-medium", missing && "text-muted-foreground")}><Name of={name} /></p>}
          {cardInfo === "art" && missing && <span className="sr-only"><Name of={name} /></span>}
          <p className="collector-line truncate text-xs" title={details.join(" · ")}>{details.join(" · ")}</p>
          <p className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
            <span className={cn(missing && "font-medium")}>{missing ? t("missing") : words("copies", { n: copies })}</span>
            {cardInfo !== "art" && (
              <span className="text-muted-foreground">
                {missing && price !== null && counted !== "version" && `${t("from")} `}
                <Price value={price} className={cn(!missing && price !== null && "text-foreground")} />
              </span>
            )}
          </p>
          {otherVersion && <p className="text-xs text-muted-foreground">{t("otherVersion")}</p>}
        </div>
      </AppLink>
      {missing && <div className="absolute top-1.5 right-1.5">{heart(row, counted)}</div>}
    </div>
  );
}

function TileBone({ i }: { i: number }) {
  const { settings: { cardInfo } } = useFrame();
  return (
    <div aria-hidden className="min-w-0">
      <CardBone />
      <div className="mt-2">
        {cardInfo !== "art" && <p className="flex h-5 items-center"><Bone className="h-3.5" style={{ width: widthOf(i) }} /></p>}
        <p className="flex h-4 items-center"><Bone className="h-3 w-1/2" /></p>
        <p className="mt-0.5 flex h-4 items-center justify-between"><Bone className="h-3 w-1/3" />{cardInfo !== "art" && <Bone className="h-3 w-1/4" />}</p>
      </div>
    </div>
  );
}
