import { Later } from "@/components/app/later.tsx";
import { CopyTools, langIn, TradesBones, TradesScreen } from "@/features/trades/index.ts";
import { Duplicates, Tools } from "@/features/trades/server.ts";
import { gameIn } from "@/lib/game.ts";
import { leaveOut, putBack } from "./actions.ts";

export default async function TradesPage({ searchParams }: PageProps<"/trades">) {
  const words = await searchParams;
  const asked = { game: gameIn(words), lang: langIn(words.lang) };
  return (
    <TradesScreen game={asked.game} tools={<Later block={Tools(asked)} fallback={<CopyTools {...asked} empty />} className="contents [&>.waiting]:contents" />}>
      <Later block={Duplicates({ ...asked, onLeaveOut: leaveOut, onPutBack: putBack })} fallback={<TradesBones />} />
    </TradesScreen>
  );
}
