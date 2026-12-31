"use client";
import { useEffect } from "react";
import { BinderBones } from "@/components/binder/cover.tsx";
import type { binder, list } from "@/contracts/cards.ts";
import type { Drawn } from "@/lib/live.tsx";
import { BinderView } from "./binder-view.tsx";
import { ListBones, ListView } from "./list-view.tsx";
import { useScreen, type Saved, type View } from "./screen.ts";

/** What the server has read: the rows of the grid and of the table, or the pockets of the binder. */
type First = { rows: Drawn<typeof list>; pockets: undefined } | { rows: undefined; pockets: Drawn<typeof binder> };

export function Cards({ first, saved }: { first: First; saved: Saved }) {
  const { view, tellSaved } = useScreen();
  useEffect(() => tellSaved(saved), [saved, tellSaved]);
  return view === "binder" ? <BinderView drawn={first.pockets} /> : <ListView drawn={first.rows} />;
}

export const CardsBones = ({ view }: { view: View }) => (view === "binder" ? <BinderBones /> : <ListBones view={view} />);
