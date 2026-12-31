"use client";
import {
  Background, BackgroundVariant, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, Position, ReactFlow, useNodesInitialized, useReactFlow, useViewportStore,
  type EdgeProps, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useEffectEvent, useMemo, useState, type CSSProperties } from "react";
import { TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import type { list, pool } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import { useIsDark } from "@/lib/use-is-dark.ts";
import { useMedia } from "@/lib/use-media.ts";
import { cn } from "@/lib/utils.ts";
import { layout, NARROW, POOL_HEAD, WIDE, type CollectionNode, type CopiesEdge, type GameNode, type PoolNode, type Port } from "./flow-layout.ts";
import { FlowTables } from "./flow-tables.tsx";
import { CoverSwatch } from "./marks.tsx";
import { useOnlyGame } from "./only-game.ts";
import { poolIn } from "./pool-panel.tsx";

// ---------- boxes and bands ----------

const Touch = ({ type, y, id }: { type: "source" | "target" } & Partial<Port>) => (
  <Handle
    id={id}
    type={type}
    position={type === "source" ? Position.Right : Position.Left}
    isConnectable={false}
    style={{ top: y ?? "50%", width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0, background: "transparent" }}
  />
);

const BOX =
  "pointer-events-auto nodrag flex size-full items-center gap-3 rounded-xl border bg-background px-3.5 text-left text-foreground outline-none hover:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/60 max-sm:gap-2 max-sm:px-2.5";

function GameBox({ data: { game, owned } }: NodeProps<GameNode>) {
  const words = useT("common");
  const press = useOnlyGame(game);
  return (
    <>
      <button type="button" {...press} className={cn(BOX, press["aria-pressed"] && "border-foreground/40")}>
        <GameMark game={game} className="size-6 max-sm:size-4" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{words(`game.${game}`)}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">{words("copies", { n: owned })}</span>
        </span>
      </button>
      <Touch type="source" />
    </>
  );
}

function PoolBox({ data: { owned, assigned, free, assignedHeight, freeHeight, inputs, outputs } }: NodeProps<PoolNode>) {
  const t = useT("collections");
  const words = useT("common");
  const { integer } = useFormat();
  const part = "flex flex-col justify-center border-t px-4 max-sm:px-3";
  return (
    <div className="size-full overflow-hidden rounded-xl border bg-background text-foreground">
      <div className="flex flex-col justify-center px-4 max-sm:px-3" style={{ height: POOL_HEAD }}>
        <span className="text-sm font-semibold">{t("flow.pool")}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{words("copies", { n: owned })}</span>
      </div>
      <div className={cn(part, "bg-primary/20")} style={{ height: assignedHeight }}>
        <span className="text-xl font-semibold tabular-nums">{integer(assigned)}</span>
        <span className="text-xs">{t("assigned")}</span>
      </div>
      <div className={cn(part, "border-dashed")} style={{ height: freeHeight }}>
        <span className="text-xl font-semibold tabular-nums">{integer(free)}</span>
        <span className="text-xs text-muted-foreground">{t("free")}</span>
      </div>
      {inputs.map((port) => <Touch key={port.id} type="target" {...port} />)}
      {outputs.map((port) => <Touch key={port.id} type="source" {...port} />)}
    </div>
  );
}

function CollectionBox({ data: { collectionId, name, hue, copies, value } }: NodeProps<CollectionNode>) {
  const t = useT("collections");
  const words = useT("common");
  return (
    <>
      <Touch type="target" />
      <AppLink prefetch={false} href={`/collections/${collectionId}`} className={BOX} draggable={false}>
        <CoverSwatch hue={hue} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="block truncate text-xs text-muted-foreground tabular-nums">
            {copies === 0 ? t("cover.empty") : words("copies", { n: copies })}
            {copies > 0 && <span className="max-sm:hidden"> · <TotalAmount total={value} as="round" /></span>}
          </span>
        </span>
      </AppLink>
    </>
  );
}

function CopiesBand({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<CopiesEdge>) {
  const { integer } = useFormat();
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  if (!data) return null;
  const { copies, width, color, labelAt } = data;
  // Near the box that it belongs to, or in the middle when the columns are close.
  const shift = Math.min(26, (targetX - sourceX) / 2);
  const [x, y] = labelAt === "source" ? [sourceX + shift, sourceY] : [targetX - shift, targetY];
  return (
    <>
      <BaseEdge path={path} interactionWidth={0} style={{ stroke: color, strokeWidth: width, strokeOpacity: 0.5 }} />
      {/* Above every band, so no other one crosses a number. */}
      <EdgeLabelRenderer>
        <span className="absolute rounded-[5px] bg-card px-1.5 text-xs font-semibold text-foreground tabular-nums" style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>{integer(copies)}</span>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { game: GameBox, pool: PoolBox, collection: CollectionBox };
const edgeTypes = { copies: CopiesBand };
const FIT = { padding: "16px", maxZoom: 1.15 } as const;

/** Fits the diagram again when its boxes or the space around them change. */
function KeepFitted({ shape, onFit }: { shape: string; onFit: () => void }) {
  const { fitView } = useReactFlow();
  const ready = useNodesInitialized();
  const width = useViewportStore((view) => view.width);
  const fitted = useEffectEvent(onFit);
  useEffect(() => {
    if (!ready || width === 0) return;
    void fitView(FIT);
    fitted();
  }, [ready, shape, width, fitView]);
  return null;
}

const COLORS = {
  "--xy-background-color": "transparent",
  "--xy-background-pattern-color": "var(--border)",
  "--xy-controls-button-background-color": "var(--popover)",
  "--xy-controls-button-background-color-hover": "var(--muted)",
  "--xy-controls-button-color": "var(--foreground)",
  "--xy-controls-button-color-hover": "var(--foreground)",
  "--xy-controls-button-border-color": "var(--border)",
  "--xy-attribution-background-color": "transparent",
} as CSSProperties;

// ---------- the tab ----------

/** Where the copies are, as a diagram and as two tables with the same numbers. */
export function Flow({ game, games, collections }: { game: Scope; games: OutputOf<typeof pool>["games"]; collections: OutputOf<typeof list>["collections"] }) {
  const t = useT("collections.flow");
  const dark = useIsDark();
  const size = useMedia("(min-width: 640px)", true) ? WIDE : NARROW;
  const touch = useMedia("(pointer: coarse)", false);
  const [zoomed, setZoomed] = useState(false);
  /** One finger scrolls the page while the whole diagram is in view. When it is larger than its frame it follows the finger. */
  const still = touch && !zoomed;
  const numbers = useMemo(() => poolIn(games, game), [games, game]);
  const { nodes, edges } = useMemo(() => layout(numbers.rows, numbers, collections, size), [collections, numbers, size]);
  if (numbers.owned === 0) return <Panel><p className="py-10 text-center text-sm text-muted-foreground">{t("empty")}</p></Panel>;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Panel title={t("title")} description={t("hint")} bodyClassName="p-0 pt-3">
        <div role="region" aria-label={t("canvas")} className="h-[24rem] overflow-hidden rounded-b-xl border-t sm:h-[34rem]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            forceColorMode={dark ? "dark" : "light"}
            fitView
            fitViewOptions={FIT}
            minZoom={0.3}
            maxZoom={1.8}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            // The wheel goes on scrolling the page. Ctrl and the wheel, two fingers and the buttons zoom.
            zoomOnScroll={false}
            preventScrolling={false}
            panOnDrag={!still}
            className={still ? "**:touch-pan-y!" : undefined}
            style={COLORS}
            ariaLabelConfig={{
              // The boxes are plain buttons and links, so the help about moving them would be wrong.
              "node.a11yDescription.default": "",
              "node.a11yDescription.keyboardDisabled": "",
              "edge.a11yDescription.default": "",
              "controls.ariaLabel": t("controls"),
              "controls.zoomIn.ariaLabel": t("zoomIn"),
              "controls.zoomOut.ariaLabel": t("zoomOut"),
              "controls.fitView.ariaLabel": t("fit"),
            }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
            <Controls showInteractive={false} fitViewOptions={FIT} onZoomIn={() => setZoomed(true)} onFitView={() => setZoomed(false)} />
            <KeepFitted shape={`${game}-${size.gap}-${nodes.length}`} onFit={() => setZoomed(false)} />
          </ReactFlow>
        </div>
      </Panel>
      <FlowTables numbers={numbers} collections={collections} />
    </div>
  );
}
