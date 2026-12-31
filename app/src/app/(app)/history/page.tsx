import { Later } from "@/components/app/later.tsx";
import { choicesIn, HistoryBones, HistoryScreen } from "@/features/history/index.ts";
import { FirstMovements } from "@/features/history/server.ts";
import { gameIn } from "@/lib/game.ts";
import { cancelImport, cancelMovement } from "./actions.ts";

export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const words = await searchParams;
  const { search, kind, days } = choicesIn(words);
  return (
    <HistoryScreen onCancel={cancelMovement} onCancelImport={cancelImport}>
      <Later block={FirstMovements({ game: gameIn(words), filters: { search, kind, days } })} fallback={<HistoryBones />} />
    </HistoryScreen>
  );
}
