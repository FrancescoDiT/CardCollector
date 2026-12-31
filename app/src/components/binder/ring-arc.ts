// The piece of the rings that is seen above a page in the air, and the rest, which stays on the real ones.
import { RING, mix, smooth, type Side } from "./curl.ts";

/** A piece of the rings, between two angles. 0 is where the page comes from, PI is the other side. */
export type Arc = [from: number, to: number];

/** The two ends of a piece of the rings, from the left. Each is in the hole of a page, which gets thinner as the page stands upright. */
function endsOfArc(arc: Arc, side: Side) {
  const end = (angle: number) => ({ x: side * RING.holes * Math.cos(angle), flat: Math.abs(Math.cos(angle)) });
  const [first, last] = [end(arc[0]), end(arc[1])];
  const [a, b] = first.x < last.x ? [first, last] : [last, first];
  const cap = RING.metal / 2;
  return {
    left: { x: Math.min(a.x - cap * a.flat, b.x - cap * b.flat), flat: a.flat },
    right: { x: Math.max(a.x + cap * a.flat, b.x + cap * b.flat), flat: b.flat },
  };
}

const fromSpine = (x: number) => `calc(50% + ${x.toFixed(2)}px)`;
/** How much of the metal is seen in a hole. When the page lies down, the drawing of the rings is already dark there. */
const inHole = (flat: number) => `rgb(0 0 0 / ${mix(0.12, 1, smooth((flat - 0.75) / 0.25)).toFixed(3)})`;

/** Shows a piece of the rings above a page. Its ends sink in the dark of the holes. */
export function showArc(rings: HTMLElement, arc: Arc | null, side: Side) {
  rings.style.display = arc ? "" : "none";
  if (!arc) return;
  const { left, right } = endsOfArc(arc, side);
  const deep = (flat: number) => Math.min(9 * flat, (right.x - left.x) / 2);
  rings.style.maskImage = `linear-gradient(90deg, ${[
    `#0000 ${fromSpine(left.x)}`,
    `${inHole(left.flat)} ${fromSpine(left.x)}`,
    `#000 ${fromSpine(left.x + deep(left.flat))}`,
    `#000 ${fromSpine(right.x - deep(right.flat))}`,
    `${inHole(right.flat)} ${fromSpine(right.x)}`,
    `#0000 ${fromSpine(right.x)}`,
  ].join()})`;
}

/** Leaves on the real rings only what the copies do not show, or their soft shadow would be there twice. */
export function showRest(rings: HTMLElement, copied: Arc | null, side: Side) {
  rings.style.maskImage = "";
  if (!copied) return;
  const { left, right } = endsOfArc(copied, side);
  rings.style.maskImage = `linear-gradient(90deg, #000 ${fromSpine(left.x)}, #0000 ${fromSpine(left.x)} ${fromSpine(right.x)}, #000 ${fromSpine(right.x)})`;
}
