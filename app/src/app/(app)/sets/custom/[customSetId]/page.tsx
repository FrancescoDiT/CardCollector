import { Later } from "@/components/app/later.tsx";
import { cardsIn, ChecklistBones, CustomHeadBones, SetScreen } from "@/features/sets/index.ts";
import { CustomCards, CustomHead } from "@/features/sets/server.ts";
import { createCollection } from "../../../collections/actions.ts";
import { wishDoors } from "../../../wishlist/doors.ts";
import { removeSet, wishMissing } from "../actions.ts";
import { setDoors } from "../doors.ts";

const doors = { setDoors, onRemove: removeSet, onCreateCollection: createCollection };

export default async function CustomSetPage({ params, searchParams }: PageProps<"/sets/custom/[customSetId]">) {
  const { customSetId } = await params;
  const { show } = cardsIn(await searchParams);
  return (
    <SetScreen key={customSetId} head={<Later block={CustomHead({ customSetId, doors })} fallback={<CustomHeadBones />} />}>
      <Later block={CustomCards({ customSetId, show, wishDoors, onWishMissing: wishMissing })} fallback={<ChecklistBones chosen />} />
    </SetScreen>
  );
}
