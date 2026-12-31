import { Later } from "@/components/app/later.tsx";
import { CardsBones, CollectionScreen, HeadBones, viewIn } from "@/features/collections/index.ts";
import { Cards, Head } from "@/features/collections/server.ts";
import { putIn } from "../../cards/actions.ts";
import { takeOut } from "../../cards/[printingId]/actions.ts";
import { createPlace } from "../../places/actions.ts";
import { setDoors } from "../../sets/custom/doors.ts";
import { backToArrival, fillPlaces, keepOrder, moveCard, removeCollection, updateCollection } from "../actions.ts";

const doors = {
  onUpdate: updateCollection, onRemove: removeCollection, onPutIn: putIn, onTakeOut: takeOut, onFill: fillPlaces,
  onMoveCard: moveCard, onKeepOrder: keepOrder, onBackToArrival: backToArrival, onNewPlace: createPlace, setDoors,
};

export default async function CollectionPage({ params, searchParams }: PageProps<"/collections/[collectionId]">) {
  const { collectionId } = await params;
  const view = viewIn(await searchParams);
  return (
    <CollectionScreen key={collectionId} collectionId={collectionId} doors={doors} head={<Later block={Head({ collectionId, view })} fallback={<HeadBones />} />}>
      {/* The binder dims itself, and only for other cards: a card that has just moved or left must not take the light away from the pages. */}
      <Later block={Cards({ collectionId, view })} fallback={<CardsBones layout={view.view} />} className="data-old:opacity-100!" />
    </CollectionScreen>
  );
}
