"use client";
import { useFrame } from "@/components/app/frame.tsx";
import type { Scope } from "@/lib/game.ts";
import { BinderPageBones } from "./binder-page.tsx";
import { CollectionsBones } from "./collections-list.tsx";
import { CompletionBones, RaritiesBones } from "./game-details.tsx";
import { GamesRow } from "./games-row.tsx";
import { Heading } from "./heading.tsx";
import { LastAddedBones } from "./last-added.tsx";
import { Layout } from "./layout.tsx";
import { ReleasesBones } from "./releases.tsx";
import { ValueBones } from "./value-block.tsx";

/** The overview until the server has said whether there are cards. */
export function OverviewBones({ game }: { game: Scope }) {
  const { settings: { home } } = useFrame();
  return (
    <Layout
      game={game}
      first={home}
      blocks={{
        heading: <Heading game={game} binder={null} />,
        value: <ValueBones />,
        topCards: <BinderPageBones />,
        worthALook: null,
        games: <GamesRow />,
        completion: <CompletionBones />,
        rarities: <RaritiesBones />,
        lastAdded: <LastAddedBones />,
        collections: <CollectionsBones />,
        releases: (wide) => <ReleasesBones wide={wide} />,
      }}
    />
  );
}
