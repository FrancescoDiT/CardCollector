import { Fragment, type ReactNode } from "react";
import { Page } from "@/components/app/panel.tsx";
import type { Settings } from "@/contracts/settings.ts";
import type { Scope } from "@/lib/game.ts";

type Blocks = Record<"heading" | "value" | "topCards" | "worthALook" | "games" | "completion" | "rarities" | "lastAdded" | "collections", ReactNode> & {
  releases: (wide: boolean) => ReactNode;
};

/** The order of the overview, for its blocks and for their placeholders. The first one is the choice `home` of the settings. */
export function Layout({ game, first, blocks }: { game: Scope; first: Settings["home"]; blocks: Blocks }) {
  const { heading, value, topCards, worthALook, games, completion, rarities, lastAdded, collections, releases } = blocks;
  return (
    <Page>
      {heading}
      {first === "releases" && releases(true)}
      {first === "binder" ? <div className="grid gap-(--space-gap) lg:grid-cols-[minmax(17rem,24rem)_minmax(0,1fr)]">{topCards}{value}</div> : value}
      {worthALook}
      {game ? <div className="grid gap-(--space-gap) lg:grid-cols-2">{completion}{rarities}</div> : <Fragment key="games">{games}</Fragment>}
      {lastAdded}
      {first === "releases" ? collections : <div className="grid gap-(--space-gap) lg:grid-cols-2">{collections}{releases(false)}</div>}
    </Page>
  );
}
