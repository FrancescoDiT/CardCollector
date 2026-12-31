"use client";
import type { ReactNode } from "react";
import { Panel } from "@/components/app/panel.tsx";
import { CardGrid, CardGridBones } from "@/components/cards/card-grid.tsx";
import { CardTile, type Owned } from "@/components/cards/card-tile.tsx";
import { useT } from "@/i18n/use-t.ts";
import { ViewAll } from "./view-all.tsx";

function Recent({ children }: { children: ReactNode }) {
  const t = useT("home.recent");
  return <Panel title={t("title")} description={t("hint")} action={<ViewAll href="/cards" />}>{children}</Panel>;
}

export const LastAdded = ({ items }: { items: readonly Owned[] }) => <Recent><CardGrid>{items.map((card) => <CardTile key={card.holdingId} card={card} />)}</CardGrid></Recent>;
export const LastAddedBones = () => <Recent><CardGridBones count={12} /></Recent>;
