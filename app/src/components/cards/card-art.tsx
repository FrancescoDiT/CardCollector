"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { CARD_CORNERS, CARD_RATIO } from "@/components/app/bones.tsx";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import { card as cardFile, door as doorFile, ImageSize } from "@/contracts/images.ts";
import type { CardLanguage, LocalName } from "@/contracts/values.ts";
import { useLanguage } from "@/i18n/use-t.ts";
import { addressOf } from "@/lib/address-of.ts";
import { readPicturesAgain } from "@/lib/picture-line.ts";
import { cn } from "@/lib/utils.ts";
import { CardFront } from "./card-front.tsx";
import { usePicture } from "./use-picture.ts";

type Lang = z.output<typeof CardLanguage>;
type Size = z.output<typeof ImageSize>;
type Brief = z.output<typeof PrintingBrief>;
/** What the front needs is in every reading that has a card. */
type Card = Pick<Brief, "printingId" | "game" | "name" | "number" | "picture"> & { set: Pick<Brief["set"], "code"> };
/** `dimmed` is for a card that the person does not have. Inside a `group/dimmed` its picture comes up a little under the pointer. */
type Look = { className?: string; dimmed?: boolean };

/** The address of a picture, for what draws it by itself. `usePicture` says when it can be asked. */
export const cardPicture = (printingId: Brief["printingId"], lang: Lang, size: Size) => addressOf(cardFile, { printingId, lang, size });

/** After a yes of `images.readAgain`, so that every size of the card on this page is the new one, without a reload. */
export const showNewPicture = (printingId: Brief["printingId"], lang: Lang) => readPicturesAgain(ImageSize.options.map((size) => cardPicture(printingId, lang, size)));

/**
 * A card on every screen: its picture, a shape with the same size until it arrives, and the drawn front when there is none. `small` is for the rows of a
 * list, `large` for the page of the card. The language is the one that the reading has chosen: `lang` is for who can choose another one that has a picture.
 */
export function CardArt({ card: { printingId, picture, set, ...card }, lang = picture?.lang, size = "medium", ...look }: Look & { card: Card; lang?: Lang; size?: Size }) {
  return <Art {...look} name={card.name} address={lang ? cardPicture(printingId, lang, size) : null} front={<CardFront {...card} code={set.code ?? ""} dimmed={look.dimmed} />} />;
}

/** One of the nine cards of the login and of the registration, from the list `DOOR` of src/server/images/door.ts. `place` goes from 1 to 9. */
export function DoorArt({ place, card: { game, set, number, name }, ...look }: Look & { place: number; card: { game: Brief["game"]; set: string; number: string; name: string } }) {
  const english = { text: name, lang: "en" } as const;
  return <Art {...look} name={english} address={addressOf(doorFile, { place: String(place) })} front={<CardFront game={game} name={english} code={set} number={number} />} />;
}

function Art({ address, name, front, dimmed, className }: Look & { address: string | null; name: z.output<typeof LocalName>; front: ReactNode }) {
  const { place, state, waited, version } = usePicture<HTMLDivElement>(address);
  const lang = name.lang === useLanguage() ? undefined : name.lang;
  return (
    <div ref={place} className={cn("relative w-full overflow-hidden", dimmed && state !== "missing" && "opacity-40 grayscale transition-opacity group-hover/dimmed:opacity-65", className)} style={{ aspectRatio: CARD_RATIO, borderRadius: CARD_CORNERS }}>
      {state === "waiting" && <span role="img" aria-label={name.text} lang={lang} className="bone absolute inset-0" />}
      {state === "here" && (
        <img key={version} src={address!} alt={name.text} lang={lang} draggable={false} className={cn("size-full object-cover", waited && "animate-in duration-300 fade-in")} />
      )}
      {state === "missing" && front}
    </div>
  );
}
