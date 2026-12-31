import { useGameChoice } from "@/components/app/game-switch.tsx";
import { useT } from "@/i18n/use-t.ts";
import type { OneGame } from "./limits.ts";

/** Shows only one game, and with another press all of them again. */
export function useOnlyGame(one: OneGame) {
  const t = useT("collections.flow");
  const words = useT("common.game");
  const { game, choose } = useGameChoice();
  const on = game === one;
  return { "aria-pressed": on, title: on ? words("showAll") : t("onlyGame", { game: words(one) }), onClick: () => choose(on ? null : one) } as const;
}
