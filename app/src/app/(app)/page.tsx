import { Later } from "@/components/app/later.tsx";
import { daysIn, OverviewBones } from "@/features/home/index.ts";
import { Overview } from "@/features/home/server.ts";
import { gameIn } from "@/lib/game.ts";

export default async function Home({ searchParams }: PageProps<"/">) {
  const words = await searchParams;
  const game = gameIn(words);
  return <Later block={Overview({ game, days: daysIn(words) })} fallback={<OverviewBones game={game} />} />;
}
