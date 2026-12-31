import { type Place, type Side } from "./curl.ts";
import type { LeafPicture } from "./leaf-picture.ts";

/** A page in the air: it lifts under the pointer, or it goes to the other side. */
export type Leaf = {
  /** The side it comes from. */
  side: Side;
  /** First page on screen when this one lies where it comes from. */
  from: number;
  order: number;
  picture: LeafPicture;
  place: Place;
  /** How much it is lifted. 1 is well open. */
  lift: number;
  speed: number;
  /** Row of the pointer that lifts it. */
  row: number;
  /** Its way to the other side, from 0 to 1. */
  p: number;
  /** Its speed: 1 when it goes there, -1 when it comes back. In between it slows down and changes direction. */
  way: number;
  /** The part of the real page that still lies down, as a clip path. Null when the picture has to be drawn. */
  clip: string | null;
};

/**
 * How the lift of a page follows what it is asked for. A lively page goes a little too far and comes back. A page that closes aims below zero, so it arrives
 * instead of getting nearer and nearer.
 */
const MOODS = {
  lively: { stiffness: 230, damping: 23, below: 0 },
  soft: { stiffness: 56, damping: 15, below: 0.05 },
  quick: { stiffness: 256, damping: 32, below: 0.15 },
};
/** Moves the lift of a page towards `target`, for `ms`. True while it changes. */
export function spring(leaf: Leaf, target: number, mood: keyof typeof MOODS, ms: number) {
  const { stiffness, damping, below } = MOODS[mood];
  const aim = target === 0 ? -below : target;
  for (let left = ms; left > 0; left -= 8) {
    const dt = Math.min(8, left) / 1000;
    leaf.speed += (stiffness * (aim - leaf.lift) - damping * leaf.speed) * dt;
    leaf.lift += leaf.speed * dt;
  }
  const arrived = target === 0 ? leaf.lift <= 0 : Math.abs(target - leaf.lift) < 0.002 && Math.abs(leaf.speed) < 0.01;
  if (arrived) {
    leaf.lift = target;
    leaf.speed = 0;
  }
  return !arrived;
}
