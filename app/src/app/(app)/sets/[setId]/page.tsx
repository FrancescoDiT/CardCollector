import { Later } from "@/components/app/later.tsx";
import { cardsIn, ChecklistBones, CompletionBones, HeadBones, SetScreen } from "@/features/sets/index.ts";
import { Cards, Head } from "@/features/sets/server.ts";
import { wishDoors } from "../../wishlist/doors.ts";
import { remind, wishMissing } from "../actions.ts";

export default async function SetPage({ params, searchParams }: PageProps<"/sets/[setId]">) {
  const { setId } = await params;
  return (
    <SetScreen key={setId} head={<Later block={Head({ setId, onRemind: remind })} fallback={<HeadBones />} />}>
      <Later
        block={Cards({ setId, ...cardsIn(await searchParams), wishDoors, onWishMissing: wishMissing })}
        fallback={<div className="flex flex-col gap-(--space-gap)"><CompletionBones /><ChecklistBones /></div>}
      />
    </SetScreen>
  );
}
