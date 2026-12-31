"use client";
import { useSearchParams } from "next/navigation";
import { copyArrived } from "@/components/app/copy-arrived.ts";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { checklist, missing, type wishMissing } from "@/contracts/sets.ts";
import { useWishes, type WishDoors } from "@/features/wishlist/index.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { read, useSender, type Action } from "@/lib/calls.ts";
import type { Drawn } from "@/lib/live.tsx";
import { Checklist, type ListOfCards } from "./checklist.tsx";
import { cardsIn } from "./choices.ts";
import { placeOf } from "./completion-panel.tsx";
import { HeartButton } from "./heart-button.tsx";
import { missingText } from "./missing-text.ts";
import { MissingTools } from "./missing-tools.tsx";
import type { SetFacts } from "./set-head.tsx";

/** The cards of an expansion. What is wished here goes to the collection that completes it, when there is only one. */
export function SetCards({ set: { setId, game, code, name, collections }, drawn, wishDoors, onWishMissing }: {
  set: Pick<SetFacts, "setId" | "game" | "code" | "name" | "collections">;
  drawn: Drawn<typeof checklist>;
  wishDoors: WishDoors;
  onWishMissing: Action<typeof wishMissing>;
}) {
  const t = useT("sets.copy");
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const { countBy } = cardsIn(Object.fromEntries(useSearchParams()));
  const wishes = useWishes(wishDoors);
  const wishAll = useSender(onWishMissing);
  const of = { setId, countBy };
  const byVersion = countBy === "version";
  const collectionId = collections.length === 1 ? collections[0]!.collectionId : null;
  const copy = async (withPrices: boolean) => {
    const answer = await read(missing, of);
    if (!answer?.ok) return answer ? sayRefused(answer.error) : undefined;
    const text = missingText(answer.data, { set: code ? `${name.text} (${code})` : name.text, byVersion, withPrices, language, currency });
    await copyArrived("sets-copy", text, { done: t("copied", { n: answer.data.cards.length }), fields: t(withPrices ? "fieldsWithPrices" : "fields") });
  };
  return (
    <>
      <Checklist
        contract={checklist as ListOfCards}
        of={of}
        drawn={drawn}
        counting={byVersion ? "version" : placeOf(game)}
        heart={(row, counted) => <HeartButton row={row} variantId={counted === "version" ? row.version.variantId : null} collectionId={collectionId} wishes={wishes} />}
        tools={({ toWish }) => <MissingTools toWish={toWish} onCopy={copy} onWish={() => wishAll(of)} />}
      />
      {wishes.window}
    </>
  );
}
