"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { calm } from "@/lib/calm.ts";
import { copyOf } from "./leaf-picture.ts";
import { pocketAt, versionOf, type Pockets } from "./pockets.ts";
import type { PageTurner } from "./turning-pages.tsx";

/** Time of a card on its way to a pocket, of the change from its picture to the real card, and of a card that comes or leaves. */
const LAND_MS = 280;
const MELT_MS = 80;
const FADE_MS = 200;
export const SLOWING = "cubic-bezier(0.2, 0.75, 0.3, 1)";
/** A card moved by hand swaps with one other card. When more of them change pocket, it is another order or a search. */
const SWAP = 2;
/** What is seen of a card in its pocket while it is in hand: the opacity it has in the binder. */
const HELD = 0.35;

type Spot = { left: number; top: number; width: number };

/** A card in hand when it was let go: its picture, where it was on the screen and the pocket it came from. */
export type Hand = { picture: HTMLElement; spot: Spot; from: number };

type Open = Map<number, HTMLElement>;
/** The pockets of the last render, and what the open ones had inside. */
type Before = { pockets: Pockets; looks: Map<number, Element | null> };

/** The pocket of each card. */
const placesOf = (pockets: Pockets) => new Map(pockets.map((pocket, i) => [versionOf(pocket), i] as const).filter(([version]) => version !== null));

/**
 * No card changes in one frame. One that is put down goes on to its pocket, the one it swaps with goes the other way, and one that comes or leaves fades. The
 * pockets already have what they will show: what moves is a picture in `air`, above the pages.
 */
export function useSettling({
  area,
  air,
  turner,
  handRef,
  pockets,
  openPages,
  holding,
}: {
  area: RefObject<HTMLElement | null>;
  air: RefObject<HTMLElement | null>;
  turner: RefObject<PageTurner | null>;
  /** Set when a card is let go. */
  handRef: RefObject<Hand | null>;
  pockets: Pockets;
  /** The numbers of the open pages, as one value. */
  openPages: string;
  holding: boolean;
}) {
  const before = useRef<Before>(null);

  useLayoutEffect(() => {
    const open: Open = new Map();
    area.current?.querySelectorAll<HTMLElement>("[data-page]:not([inert]) [data-pocket]").forEach((pocket) => open.set(Number(pocket.dataset.pocket), pocket));
    const [was, hand] = [before.current, handRef.current];
    before.current = { pockets, looks: new Map([...open].map(([i, pocket]) => [i, pocket.firstElementChild])) };
    handRef.current = null;
    if (!was || calm() || (was.pockets === pockets && !hand)) return;
    // A picture says that it is loaded in a second render, which comes right after this one.
    queueMicrotask(() => air.current && settle(air.current, open, was, pockets, hand, () => turner.current?.isTurning()));
  }, [air, area, handRef, holding, openPages, pockets, turner]);
}

function settle(air: HTMLElement, open: Open, was: Before, pockets: Pockets, hand: Hand | null, isTurning: () => boolean | undefined) {
  const origin = air.getBoundingClientRect();
  const [then, now] = [placesOf(was.pockets), placesOf(pockets)];
  const inHand = versionOf(hand && was.pockets[hand.from]);

  /** Puts something above the pages. */
  const above = (node: Element, { left, top, width }: Spot) => {
    const box = document.createElement("div");
    box.style.cssText = `position:absolute;left:${left - origin.left}px;top:${top - origin.top}px;width:${width}px`;
    box.append(node);
    air.append(box);
    return box;
  };
  const leave = (look: Element, spot: Spot, opacity = 1) => {
    const box = above(look, spot);
    box.animate([{ opacity }, { opacity: 0, scale: 0.94 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" }).onfinish = () => box.remove();
  };
  /** Brings a picture to a pocket. The real card comes out below it when it stops, and then the picture fades. */
  const land = (picture: Element, from: Spot, pocket: HTMLElement, opacity = 0) => {
    const spot = pocket.getBoundingClientRect();
    const box = above(picture, spot);
    const card = pocket.firstElementChild!;
    // A page that still turns would bring a second one. The class also changes the copies in the air.
    if (isTurning()) card.classList.add("invisible");
    const melt = () => {
      if (isTurning() && card.isConnected && !card.closest("[inert]")) return requestAnimationFrame(melt);
      card.classList.remove("invisible");
      box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MELT_MS, fill: "forwards" }).onfinish = () => box.remove();
    };
    box.animate([{ translate: `${from.left - spot.left}px ${from.top - spot.top}px` }, { translate: "0px 0px" }], { duration: LAND_MS, easing: SLOWING, fill: "forwards" }).onfinish = melt;
    card.animate([{ opacity }, { opacity: 1 }], { delay: LAND_MS - MELT_MS / 2, duration: MELT_MS / 2, fill: "backwards" });
  };

  const moved = [...now].filter(([version, i]) => (then.get(version) ?? i) !== i).length;
  // Below a page that turns nothing else has to move.
  if (moved <= SWAP && !isTurning()) {
    open.forEach((pocket, i) => {
      const [had, has] = [pocketAt(was.pockets, i), pocketAt(pockets, i)];
      // A page that has just been read, or that the answer does not have any more.
      if (had === undefined || has === undefined) return;
      const [old, version] = [versionOf(had), versionOf(has)];
      // The place of a card that is missing comes and goes too. An empty pocket and the mark of another game are one
      // element, which stays.
      if (old === version && (had?.kind === "missing") === (has?.kind === "missing")) return;
      const look = was.looks.get(i);
      // A card that goes to another open pocket is seen on its way. Something still on the page is never taken away.
      if (look && !look.isConnected && (old === inHand || !open.has(now.get(old) ?? -1))) leave(look, pocket.getBoundingClientRect(), old && old === inHand ? HELD : 1);
      // Below a card that leaves, the place is there from the start.
      if (version ? version === inHand : old || !has) return;
      const from = then.get(version) ?? -1;
      const start = was.looks.has(from) && open.get(from);
      if (start) land(copyOf(pocket.firstElementChild!), start.getBoundingClientRect(), pocket);
      else pocket.firstElementChild!.animate([{ opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1 }], { duration: FADE_MS, easing: "ease-out" });
    });
  }

  if (!hand) return;
  const { picture, spot, from } = hand;
  // It was drawn with its middle under the pointer.
  picture.style.translate = "none";
  const to = now.get(inHand) ?? -1;
  const pocket = open.get(to);
  // Its pocket may be on a page that is only now turning back.
  if (!pocket || !was.looks.has(to)) return leave(picture, spot);
  land(picture, spot, pocket, to === from ? HELD : 0);
  picture.animate([{ rotate: "3deg" }, { rotate: "0deg", boxShadow: "none" }], { duration: LAND_MS, easing: SLOWING, fill: "forwards" });
}
