"use client";
import { RefreshCwIcon } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { Bone, CARD_RATIO, CardBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Segmented } from "@/components/app/segmented.tsx";
import HoloCard from "@/components/bits/HoloCard";
import { CardArt, cardPicture, showNewPicture } from "@/components/cards/card-art.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { usePicture } from "@/components/cards/use-picture.ts";
import { Button } from "@/components/ui/button";
import type { head } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { readAgain } from "@/contracts/images.ts";
import type { CardLanguage } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { sendFile } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { foilOf, isShiny } from "./foil.ts";
import { OwnPicture, type OwnPhoto } from "./own-picture.tsx";
import { useVersion } from "./screen.ts";

type Card = OutputOf<typeof head>;
type Lang = z.output<typeof CardLanguage>;

export function PictureBones() {
  return <div aria-hidden className="flex flex-col items-center gap-4"><CardBone /><Bone className="h-7 w-40" /></div>;
}

/** The picture of the catalogue, or the photos of the owned copies. */
export function CardPicture({ card, photos }: { card: Card; photos: readonly OwnPhoto[] }) {
  const t = useT("cardPage.picture");
  const languages = useT("common.language");
  const { printing, pictures, versions, firstVersion } = card;
  const [source, setSource] = useState<"catalogue" | "own">("catalogue");
  const [lang, setLang] = useState(printing.picture?.lang);
  const version = useVersion(versions, firstVersion);
  const both = pictures.includes("it") && pictures.includes("en");
  return (
    <div className="flex flex-col items-center gap-4">
      {photos.length > 0 && (
        <Segmented
          label={t("source")}
          value={source}
          onChange={setSource}
          options={[{ value: "catalogue", label: t("catalogue") }, { value: "own", label: t("own") }]}
        />
      )}
      {source === "own" && photos.length > 0 ? <OwnPicture photos={photos} name={printing.name} /> : (
        <>
          <LargePicture printing={printing} version={version} lang={lang} />
          {lang && (
            <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-2">
              {both && <Segmented label={t("language")} value={lang} onChange={setLang} options={(["it", "en"] as const).map((value) => ({ value, label: languages(value) }))} />}
              <ReadAgain printingId={printing.printingId} lang={lang} short={both} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The foil follows the version that is chosen in the prices. */
function LargePicture({ printing, version, lang }: { printing: Card["printing"]; version: Card["versions"][number]; lang: Lang | undefined }) {
  const { settings: { cardHover } } = useFrame();
  const { place, state, version: arrival } = usePicture<HTMLDivElement>(lang ? cardPicture(printing.printingId, lang, "large") : null);
  const moves = cardHover === "holo" || cardHover === "glare";
  if (state === "missing" || !moves) {
    return <CardHover shiny={isShiny(printing, version)} className="w-full"><CardArt card={state === "missing" ? { ...printing, picture: null } : printing} lang={state === "missing" ? undefined : lang} size="large" className="shadow-xl" /></CardHover>;
  }
  const ratio = printing.game === "yugioh" ? "59 / 86" : CARD_RATIO; // as large as the real card, before and after it arrives
  return (
    <div ref={place} className="flex w-full justify-center" style={{ aspectRatio: ratio }}>
      {state === "waiting" ? <CardBone className="h-full" /> : (
        <HoloCard
          key={arrival}
          image={cardPicture(printing.printingId, lang!, "large")}
          alt={printing.name.text}
          width={360}
          radius={15}
          hoverScale={1.02}
          tiltMax={12}
          style={{ "--hc-ratio": ratio } as CSSProperties}
          {...foilOf(printing, version)}
        />
      )}
    </div>
  );
}

/** For a picture that is wrong, or that has not arrived. */
function ReadAgain({ printingId, lang, short }: { printingId: Card["printing"]["printingId"]; lang: Lang; short: boolean }) {
  const t = useT("cardPage.picture");
  const [press, off] = useOnce(async () => {
    const answer = await sendFile(readAgain, { printingId, lang });
    if (!answer.ok) return void sayRefused(answer.error);
    if (answer.data.changed) await showNewPicture(printingId, lang);
    toast(t(answer.data.changed ? "changed" : "same"));
  });
  const icon = <RefreshCwIcon className={cn(off && "motion-safe:animate-spin")} />;
  if (short) return <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t("again")} title={t("again")} aria-disabled={off || undefined} onClick={() => void press()}>{icon}</Button>;
  return <Button variant="ghost" size="sm" className="text-muted-foreground" aria-disabled={off || undefined} onClick={() => void press()}>{icon}{t("again")}</Button>;
}
