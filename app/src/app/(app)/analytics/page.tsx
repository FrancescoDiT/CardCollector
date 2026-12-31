import { periodIn } from "@/features/analytics/index.ts";
import { Analytics } from "@/features/analytics/server.ts";
import { gameIn } from "@/lib/game.ts";

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const words = await searchParams;
  return <Analytics game={gameIn(words)} chosen={periodIn(words)} />;
}
