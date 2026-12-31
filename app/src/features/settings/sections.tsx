"use client";
// The sections of the page, in its order.
import type { ComponentType, ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import type { settings } from "@/i18n/en/settings.ts";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { AccentRow, DrawnRow, PickerRow, Row, SwitchRow } from "./controls.tsx";
import { BackdropDrawing, CardViewDrawing, DensityDrawing, FontDrawing, HomeDrawing, NavDrawing, PaletteDrawing, RadiusDrawing } from "./drawings.tsx";
import { Notices } from "./notices.tsx";
import { SampleCard } from "./sample-card.tsx";

/** What the server draws inside a section. */
export type Blocks = { sources: ReactNode; newPlace: ReactNode; places: ReactNode; photoSpace: ReactNode; data: ReactNode; accounts: ReactNode };
type SectionId = keyof typeof settings.section;
type Section = { id: SectionId; Content: ComponentType<Blocks> };

const ROWS = "divide-y py-2";

function Appearance() {
  const t = useT("settings");
  return (
    <Panel title={t("section.appearance")} bodyClassName={ROWS}>
      <PickerRow name="mode" />
      <DrawnRow name="palette" drawing={(value) => <PaletteDrawing value={value} />} />
      <AccentRow />
      <DrawnRow name="font" drawing={(value) => <FontDrawing value={value} />} />
      <DrawnRow name="radius" drawing={(value) => <RadiusDrawing value={value} />} />
      <DrawnRow name="density" drawing={(value) => <DensityDrawing value={value} />} />
    </Panel>
  );
}

function Navigation() {
  const t = useT("settings");
  return (
    <Panel title={t("section.navigation")} bodyClassName={ROWS}>
      <DrawnRow name="nav" hint={t("hint.nav")} drawing={(value) => <NavDrawing value={value} />} />
      <DrawnRow name="home" drawing={(value) => <HomeDrawing value={value} />} />
    </Panel>
  );
}

function Cards() {
  const t = useT("settings");
  return (
    <Panel title={t("section.cards")} bodyClassName="@container py-2">
      <div className="grid @2xl:grid-cols-[minmax(0,1fr)_16rem] @2xl:grid-rows-[auto_1fr] @2xl:gap-x-8">
        <DrawnRow name="cardView" drawing={(value) => <CardViewDrawing value={value} />} />
        {/* As tall as the largest size with every line of text, so nothing around it moves. */}
        <figure className="flex h-[27rem] flex-col items-center justify-center gap-3 border-t py-3.5 @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 @2xl:border-t-0"><SampleCard /></figure>
        <div className="divide-y border-t">
          <PickerRow name="cardSize" />
          <PickerRow name="cardInfo" />
          <PickerRow name="cardHover" hint={t("hint.cardHover")} />
        </div>
      </div>
    </Panel>
  );
}

function Background() {
  const t = useT("settings");
  return (
    <Panel title={t("section.background")} bodyClassName={ROWS}>
      <DrawnRow name="backdrop" hint={t("hint.backdrop")} drawing={(value) => <BackdropDrawing value={value} />} />
      <SwitchRow name="animatedNumbers" />
    </Panel>
  );
}

function Language() {
  const t = useT("settings");
  return <Panel title={t("section.language")} bodyClassName={ROWS}><PickerRow name="uiLang" hint={t("hint.uiLang")} /></Panel>;
}

function NewCards() {
  const t = useT("settings");
  return (
    <Panel title={t("section.newCards")} description={t("hint.newCards")} bodyClassName={ROWS}>
      <PickerRow name="defaultCardLang" />
      <PickerRow name="defaultCondition" hint={t("hint.defaultCondition")} />
      <PickerRow name="keepCopies" hint={t("hint.keepCopies")} />
    </Panel>
  );
}

function Prices({ sources }: Blocks) {
  const t = useT("settings");
  return (
    <Panel title={t("section.prices")} bodyClassName={ROWS}>
      <PickerRow name="currency" hint={t("hint.currency")} />
      <PickerRow name="defaultRange" hint={t("hint.defaultRange")} />
      <SwitchRow name="hideValues" hint={t("hint.hideValues")} />
      <div className="pt-4 pb-2">
        <h3 className="text-sm font-medium">{t("source.title")}</h3>
        {sources}
      </div>
    </Panel>
  );
}

function Places({ newPlace, places, photoSpace }: Blocks) {
  const t = useT("places");
  return (
    <Panel title={t("title")} description={t("text")} action={newPlace} bodyClassName="py-2">
      {places}
      <div className="border-t"><Row name={t("space.title")}><div className="text-sm text-muted-foreground tabular-nums">{photoSpace}</div></Row></div>
    </Panel>
  );
}

function Data({ data }: Blocks) {
  const t = useT("settings.section");
  const text = useT("yourData")("text");
  return <Panel title={t("data")} description={text} bodyClassName="py-2">{data}</Panel>;
}

function Account({ accounts }: Blocks) {
  const t = useT("settings");
  const { userName, administrator } = useFrame();
  return (
    <Panel title={t("section.account")} bodyClassName={ROWS}>
      <Row name={userName}><AppLink href="/account" className={cn(buttonVariants({ variant: "outline" }))}>{t("account.open")}</AppLink></Row>
      {administrator && accounts}
    </Panel>
  );
}

export const SECTIONS: readonly Section[] = [
  { id: "appearance", Content: Appearance },
  { id: "navigation", Content: Navigation },
  { id: "cards", Content: Cards },
  { id: "background", Content: Background },
  { id: "language", Content: Language },
  { id: "newCards", Content: NewCards },
  { id: "prices", Content: Prices },
  { id: "notices", Content: Notices },
  { id: "places", Content: Places },
  { id: "data", Content: Data },
  { id: "account", Content: Account },
];
