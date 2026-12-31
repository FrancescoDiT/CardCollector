"use client";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { PageHeader } from "@/components/app/panel.tsx";
import type { head } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { AlertButton, WishHeart, type AlertDoors, type WishDoors } from "@/features/wishlist/index.ts";
import { CardFacts, FactsBones } from "./card-facts.tsx";
import { useVersion } from "./screen.ts";

const TITLE = "flex items-start gap-3";
const MARK = "mt-1.5 size-5 sm:mt-2";

/** The name and what the card is, with the heart of the wishlist and the bell of the price alert, both for the version on the screen. */
export function CardHead({ card, wishDoors, alertDoors }: { card: OutputOf<typeof head>; wishDoors: WishDoors; alertDoors: AlertDoors }) {
  const { printing, printing: { game, name, printingId }, otherName, versions, firstVersion, wishes } = card;
  const { variantId, alert } = useVersion(versions, firstVersion);
  return (
    <div className="flex flex-col gap-(--space-gap)">
      {/* The line is there also without a second name, so nothing moves when the card arrives. */}
      <PageHeader title={<span className={TITLE}><GameMark game={game} className={MARK} /><Name of={name} /></span>} description={otherName ? <Name of={otherName} /> : "\u00A0"}>
        <WishHeart card={printing} variantId={versions.length > 1 ? variantId : null} wished={wishes} doors={wishDoors} />
        <AlertButton printingId={printingId} variantId={variantId} alert={alert} doors={alertDoors} />
      </PageHeader>
      <CardFacts card={card} />
    </div>
  );
}

export function HeadBones() {
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <PageHeader title={<span className={TITLE}><Bone className={`${MARK} rounded-full`} /><span><WordBone chars={12} /></span></span>} description={<WordBone chars={18} />}>
        <Bone className="h-8 w-36" />
        <Bone className="h-8 w-28" />
      </PageHeader>
      <FactsBones />
    </div>
  );
}
