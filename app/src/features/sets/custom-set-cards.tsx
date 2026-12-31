"use client";
import { copyArrived } from "@/components/app/copy-arrived.ts";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { checklist, missing, type wishMissing } from "@/contracts/custom-sets.ts";
import { useWishes, type WishDoors } from "@/features/wishlist/index.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { read, useSender, type Action } from "@/lib/calls.ts";
import type { Drawn } from "@/lib/live.tsx";
import { Checklist, type ListOfCards } from "./checklist.tsx";
import type { CustomSet } from "./custom-set-head.tsx";
import { HeartButton } from "./heart-button.tsx";
import { chosenText } from "./missing-text.ts";
import { MissingTools } from "./missing-tools.tsx";

/** The cards of a custom set, in its order. What is wished here goes to the collection that completes it, when there is only one. */
export function CustomSetCards({ set: { customSetId, name, collections }, drawn, wishDoors, onWishMissing }: {
  set: CustomSet;
  drawn: Drawn<typeof checklist>;
  wishDoors: WishDoors;
  onWishMissing: Action<typeof wishMissing>;
}) {
  const t = useT("sets.copy");
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const wishes = useWishes(wishDoors);
  const wishAll = useSender(onWishMissing);
  const collectionId = collections.length === 1 ? collections[0]!.collectionId : null;
  const copy = async (withPrices: boolean) => {
    const answer = await read(missing, { customSetId });
    if (!answer?.ok) return answer ? sayRefused(answer.error) : undefined;
    const text = chosenText(answer.data, { set: name, withPrices, language, currency });
    await copyArrived("sets-copy", text, { done: t("copied", { n: answer.data.cards.length }), fields: t(withPrices ? "fieldsChosenWithPrices" : "fieldsChosen") });
  };
  return (
    <>
      <Checklist
        contract={checklist as ListOfCards}
        of={{ customSetId }}
        drawn={drawn}
        counting="chosen"
        heart={(row) => <HeartButton row={row} variantId={null} collectionId={collectionId} wishes={wishes} />}
        tools={({ toWish }) => <MissingTools toWish={toWish} onCopy={copy} onWish={() => wishAll({ customSetId })} />}
      />
      {wishes.window}
    </>
  );
}
