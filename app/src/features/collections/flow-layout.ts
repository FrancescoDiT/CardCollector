// Where the boxes and the bands of the diagram go. The pool is in the middle, the games are on its left and the collections on its right.
import { Position, type Edge, type Node, type NodeHandle } from "@xyflow/react";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import type { list } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { gamesOf, type OneGame } from "./limits.ts";
import { colorOf } from "./marks.tsx";

export const POOL_HEAD = 58;
const GAME_HEIGHT = 64;
const COLLECTION_HEIGHT = 60;
const THICKEST = 38;
/** Between two bands of a pile. */
const GAP = 8;
/** The columns. The narrow ones keep the text large enough on a phone. */
export const WIDE = { game: 184, pool: 200, collection: 232, gap: 130 };
export const NARROW = { game: 118, pool: 108, collection: 148, gap: 56 };

/** Where a band touches a box. */
export type Port = { id: string; y: number };
type Box = OutputOf<typeof list>["collections"][number];
type Counted = { game: OneGame; owned: number };
type Pool = { owned: number; assigned: number; free: number };
export type GameNode = Node<Counted, "game">;
export type PoolNode = Node<Pool & { assignedHeight: number; freeHeight: number; inputs: Port[]; outputs: Port[] }, "pool">;
export type CollectionNode = Node<Box, "collection">;
export type CopiesEdge = Edge<{ copies: number; width: number; color: string; labelAt: "source" | "target" }, "copies">;

/** The centres of a pile of bands, in order and in the middle of `height`. */
function pile(bands: { id: string; width: number }[], height: number): Port[] {
  let at = (height - bands.reduce((sum, { width }) => sum + width, 0) - GAP * Math.max(0, bands.length - 1)) / 2;
  return bands.map(({ id, width }) => {
    const y = at + width / 2;
    at += width + GAP;
    return { id, y };
  });
}

/** Given to React Flow, so a band follows the numbers and nothing is measured again. */
const port = (type: "source" | "target", x: number, y: number, id: string | null = null): NodeHandle => ({
  id, type, position: type === "source" ? Position.Right : Position.Left, x: type === "source" ? x - 1 : x, y, width: 1, height: 1,
});
/** The size of a box, also as if React Flow had measured it: only then it knows that the diagram can be fitted. */
const sized = (width: number, height: number) => ({ width, height, measured: { width, height } });

/** The tops of equal boxes in one column, around zero. */
function column(count: number, height: number, gap: number) {
  const total = count * height + (count - 1) * gap;
  return Array.from({ length: count }, (_, i) => i * (height + gap) - total / 2);
}

export function layout(games: readonly Counted[], pool: Pool, collections: readonly Box[], size: typeof WIDE) {
  const largest = Math.max(1, ...games.map(({ owned }) => owned), ...collections.map(({ copies }) => copies));
  const band = (copies: number) => Math.max(2, (copies / largest) * THICKEST);
  const into = games.filter(({ owned }) => owned > 0);
  const out = collections.filter(({ copies }) => copies > 0);
  const bands = out.map(({ collectionId, copies }) => ({ id: collectionId as string, width: band(copies) }));

  const part = (copies: number) => (copies / Math.max(1, pool.owned)) * 260;
  const assignedHeight = Math.max(76, bands.reduce((sum, { width }) => sum + width + GAP, 16), part(pool.assigned));
  const freeHeight = Math.max(76, part(pool.free));
  const poolHeight = POOL_HEAD + assignedHeight + freeHeight;
  const below = (ports: Port[]) => ports.map(({ id, y }) => ({ id, y: y + POOL_HEAD }));
  const inputs = below(pile(into.map(({ game, owned }) => ({ id: game, width: band(owned) })), assignedHeight + freeHeight));
  const outputs = below(pile(bands, assignedHeight));

  const poolX = size.game + size.gap;
  const boxX = poolX + size.pool + size.gap;
  const gameTops = column(games.length, GAME_HEIGHT, 36);
  const boxTops = column(collections.length, COLLECTION_HEIGHT, 16);
  const nodes: (GameNode | PoolNode | CollectionNode)[] = [
    ...games.map((data, i): GameNode => ({
      id: `game-${data.game}`, type: "game", position: { x: 0, y: gameTops[i]! }, ...sized(size.game, GAME_HEIGHT), data, handles: [port("source", size.game, GAME_HEIGHT / 2)],
    })),
    {
      id: "pool", type: "pool", position: { x: poolX, y: -poolHeight / 2 }, ...sized(size.pool, poolHeight), data: { ...pool, assignedHeight, freeHeight, inputs, outputs },
      handles: [...inputs.map(({ id, y }) => port("target", 0, y, id)), ...outputs.map(({ id, y }) => port("source", size.pool, y, id))],
    },
    ...collections.map((data, i): CollectionNode => ({
      id: data.collectionId, type: "collection", position: { x: boxX, y: boxTops[i]! }, ...sized(size.collection, COLLECTION_HEIGHT), data, handles: [port("target", 0, COLLECTION_HEIGHT / 2)],
    })),
  ];
  const edges: CopiesEdge[] = [
    ...into.map(({ game, owned }): CopiesEdge => ({
      id: `in-${game}`, type: "copies", source: `game-${game}`, target: "pool", targetHandle: game, data: { copies: owned, width: band(owned), color: GAME_COLOR[game], labelAt: "source" },
    })),
    ...out.map(({ collectionId, copies, takes }): CopiesEdge => ({
      id: `out-${collectionId}`, type: "copies", source: "pool", sourceHandle: collectionId, target: collectionId,
      data: { copies, width: band(copies), color: colorOf(gamesOf(takes)), labelAt: "target" },
    })),
  ];
  return { nodes, edges };
}
