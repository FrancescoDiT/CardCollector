import { Later } from "@/components/app/later.tsx";
import { AlertsBones, orderIn, WishesBones, WishlistScreen } from "@/features/wishlist/index.ts";
import { Alerts, Counts, Wishes } from "@/features/wishlist/server.ts";
import { gameIn } from "@/lib/game.ts";
import { alertDoors, wishDoors } from "./doors.ts";

export default async function WishlistPage({ searchParams }: PageProps<"/wishlist">) {
  const words = await searchParams;
  const game = gameIn(words);
  return (
    <WishlistScreen
      game={game}
      counts={<Later block={Counts({ game })} fallback={null} className="contents" />}
      wishes={<Later block={Wishes({ game, order: orderIn(words.sort), doors: wishDoors })} fallback={<WishesBones />} />}
      alerts={<Later block={Alerts({ game, doors: alertDoors })} fallback={<AlertsBones />} />}
      wishDoors={wishDoors}
      alertDoors={alertDoors}
    />
  );
}
