"use client";
import type { Scope } from "@/lib/game.ts";
import { AddedPanelBones } from "./added-panel.tsx";
import { HeadlineBones } from "./headline.tsx";
import { KindsPanelBones } from "./kinds-panel.tsx";
import { Layout } from "./layout.tsx";
import { MixPanelBones } from "./mix-panel.tsx";
import { MoversPanelBones } from "./movers-panel.tsx";
import { SpentPanelBones } from "./spent-panel.tsx";
import { TopPanelBones } from "./top-panel.tsx";
import { ValuePanelBones } from "./value-panel.tsx";

/** The page until the server has said what there is in the period. */
export const ContentBones = ({ game }: { game: Scope }) => (
  <Layout
    to={null}
    blocks={{
      headline: <HeadlineBones />,
      value: <ValuePanelBones />,
      added: <AddedPanelBones />,
      kinds: <KindsPanelBones />,
      movers: <MoversPanelBones />,
      spent: <SpentPanelBones game={game} />,
      mix: <MixPanelBones game={game} />,
      top: <TopPanelBones />,
    }}
  />
);
