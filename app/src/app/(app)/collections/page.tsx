import { Later } from "@/components/app/later.tsx";
import { CollectionsScreen, PoolBones, ShelfBones } from "@/features/collections/index.ts";
import { Collections, Pool } from "@/features/collections/server.ts";
import { gameIn } from "@/lib/game.ts";
import { setDoors } from "../sets/custom/doors.ts";
import { createCollection } from "./actions.ts";

export default async function CollectionsPage({ searchParams }: PageProps<"/collections">) {
  const game = gameIn(await searchParams);
  return (
    <CollectionsScreen game={game} onCreate={createCollection} setDoors={setDoors}>
      <Later block={Pool({ game })} fallback={<PoolBones />} />
      <Later block={Collections({ game })} fallback={<ShelfBones />} />
    </CollectionsScreen>
  );
}
