import { EyeIcon, EyeOffIcon, LanguagesIcon, LayersIcon, MoonIcon, SunIcon } from "lucide-react";
import { useFrame } from "@/components/app/frame.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { useSave } from "@/components/app/use-save.ts";
import { Game } from "@/contracts/values.ts";
import { TEXTS } from "@/i18n/texts.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useIsDark } from "@/lib/use-is-dark.ts";
import type { Row } from "./rows.tsx";

/** What finds a row: its words in both languages, whatever the interface speaks. */
export type Findable = { row: Row; words: string };
export const inBothLanguages = (textIn: (texts: (typeof TEXTS)["en"]) => string) => Object.values(TEXTS).map(textIn).join(" ");

/** What can be done from anywhere. */
export function useActions(): Findable[] {
  const t = useT("search");
  const words = useT("common");
  const dark = useIsDark();
  const { settings: { hideValues } } = useFrame();
  const save = useSave();
  const { game, choose } = useGameChoice();
  const mode = dark ? "light" : "dark";
  const values = hideValues ? "show" : "hide";
  const uiLang = useLanguage() === "it" ? "en" : "it";
  return [
    {
      row: { key: "action:mode", icon: dark ? <SunIcon /> : <MoonIcon />, text: t(`mode.${mode}`), run: () => void save({ mode }) },
      words: inBothLanguages(({ search }) => search.mode[mode]),
    },
    {
      row: { key: "action:values", icon: hideValues ? <EyeIcon /> : <EyeOffIcon />, text: words(`values.${values}`), run: () => void save({ hideValues: !hideValues }) },
      words: inBothLanguages(({ common }) => common.values[values]),
    },
    ...[null, ...Game.options].filter((other) => other !== game).map((other) => ({
      row: {
        key: `action:game-${other}`,
        icon: other ? <GameMark game={other} /> : <LayersIcon />,
        text: other ? t("onlyGame", { game: words(`game.${other}`) }) : words("game.showAll"),
        run: () => choose(other),
      },
      words: inBothLanguages(({ common, search }) => (other ? `${search.onlyGame} ${common.game[other]}` : common.game.showAll)),
    })),
    {
      row: { key: "action:language", icon: <LanguagesIcon />, text: t("language"), run: () => void save({ uiLang }) },
      words: inBothLanguages(({ common, search }) => `${search.language} ${common.language[uiLang]}`),
    },
  ];
}
