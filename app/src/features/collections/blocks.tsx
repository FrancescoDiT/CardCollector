import "server-only";
import { cache } from "react";
import type { Scope } from "@/lib/game.ts";
import * as collections from "@/server/collections/collections.ts";
import { pageData } from "@/server/next.ts";
import { CardsPart } from "./cards-part.tsx";
import { NoCollections, Shelf, Tell } from "./collections-screen.tsx";
import { HeadPart } from "./head-part.tsx";
import { PoolPanel } from "./pool-panel.tsx";
import { binderInput, tableInput, type View } from "./view.ts";

type Asked = { game: Scope };
/** The two blocks of the list need it. */
const poolOf = cache((game: Scope) => pageData((viewer) => collections.pool(viewer, { game })));

export async function Pool({ game }: Asked) {
  const pool = await poolOf(game);
  return pool.games.some(({ owned }) => owned > 0) && <PoolPanel game={game} {...pool} />;
}

export async function Collections({ game }: Asked) {
  const [{ games }, { collections: covers, all }] = await Promise.all([poolOf(game), pageData((viewer) => collections.list(viewer, { game }))]);
  return (
    <>
      <Tell count={covers.length} />
      {covers.length > 0 ? <Shelf game={game} collections={covers} games={games} /> : <NoCollections game={game} hasCards={games.some(({ owned }) => owned > 0)} elsewhere={all > 0} />}
    </>
  );
}

// ---------- the page of one ----------

type AskedOne = { collectionId: string; view: View };
/** Both blocks of the page need it. */
const oneOf = cache((collectionId: string, game: Scope) => pageData((viewer) => collections.one(viewer, { collectionId, game })));

export const Head = async ({ collectionId, view }: AskedOne) => <HeadPart collection={await oneOf(collectionId, view.game)} />;

/** The first answer about the cards, in the view that the address asks for. The browser asks for the others. */
export async function Cards({ collectionId, view }: AskedOne) {
  const collection = await oneOf(collectionId, view.game);
  if (!collection.fits) return null;
  if (view.view === "table") {
    const input = tableInput(collectionId, view, 1);
    return <CardsPart collection={collection} first={{ rows: { input, data: await pageData((viewer) => collections.copies(viewer, input)) } }} />;
  }
  const input = binderInput(collectionId, view, null);
  return <CardsPart collection={collection} first={{ pages: { input, data: await pageData((viewer) => collections.binder(viewer, input)) } }} />;
}
