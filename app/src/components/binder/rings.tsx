import type { CSSProperties } from "react";
import { RING } from "./curl.ts";

const { holes, metal } = RING;
/** Size of the picture of a ring: from the outer side of a hole to that of the facing one. */
const [WIDTH, HEIGHT] = [holes * 2 + metal, 24];
/** How high each ring looks curved, in pixels, above 0 towards the top. From above, those far from the eye lean outwards. */
const CURVES = [3, 0, -3];
/** The metal is a tube: strokes one on the other, from the edge in the shade to the thin line where the light falls. */
const METAL = [
  { width: 1, colour: "#343a40", up: 0 },
  { width: 0.84, colour: "#6d757d", up: 0.02 },
  { width: 0.66, colour: "#a5adb4", up: 0.06 },
  { width: 0.44, colour: "#dde1e4", up: 0.12 },
  { width: 0.2, colour: "#ffffff", up: 0.17 },
];
/** It gets darker where it goes down in the holes: distance from the end, and how much. */
const ENDS: readonly (readonly [at: number, dark: number])[] = [
  [0, 0.75],
  [0.1, 0.4],
  [0.24, 0.1],
  [0.38, 0],
];
/** Distance of the shadow from the metal in the middle, where the ring is higher. */
const SHADOW = holes * 0.32;

/** A picture that is copied with its page costs less than its drawing. */
const picture = (width: number, height: number, drawing: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-width / 2} ${-height / 2} ${width} ${height}" fill="none">${drawing}</svg>`)}")`;

/** Half a turn of a ring, from one hole to the other. */
const arc = (curve: number, up = 0) => `M${-holes} ${-up}A${holes} ${Math.abs(curve) || 0.001} 0 0 ${curve < 0 ? 0 : 1} ${holes} ${-up}`;
const stops = [...ENDS, ...ENDS.map(([at, dark]) => [1 - at, dark] as const).reverse()].map(([at, dark]) => `<stop offset="${at}" stop-opacity="${dark}"/>`).join("");

const RINGS = CURVES.map((curve) =>
  picture(
    WIDTH,
    HEIGHT,
    `<linearGradient id="ends" gradientUnits="userSpaceOnUse" x1="${-WIDTH / 2}" x2="${WIDTH / 2}">${stops}</linearGradient>
    <filter id="soft" x="-20%" y="-100%" width="140%" height="300%"><feGaussianBlur stdDeviation="1.3"/></filter>
    <path d="${arc(-SHADOW)}" stroke="#000" stroke-opacity=".5" stroke-width="5" filter="url(#soft)"/>
    <g stroke-linecap="round">
      ${METAL.map((line) => `<path d="${arc(curve, line.up * metal)}" stroke="${line.colour}" stroke-width="${line.width * metal}"/>`).join("")}
      <path d="${arc(curve)}" stroke="url(#ends)" stroke-width="${metal}"/>
    </g>
    <path d="M0 ${-curve - metal / 2}v${metal}" stroke="#000" stroke-opacity=".45" stroke-width=".8"/>`,
  ),
);

/**
 * The rings of an open binder, seen from above, one for each row of pockets. Each comes out of the hole of a page, goes over the spine and down in the hole of
 * the facing page. While a page turns, copies of them show only the piece that is above it.
 */
export function Rings() {
  return (
    <span data-rings aria-hidden style={{ width: WIDTH }} className="pointer-events-none absolute inset-y-0 left-1/2 z-6 grid -translate-x-1/2 grid-rows-3 items-center max-lg:hidden">
      {RINGS.map((backgroundImage, i) => (
        <i key={i} style={{ height: HEIGHT, backgroundImage }} />
      ))}
    </span>
  );
}

const HOLE = {
  width: 12,
  height: 16,
  // The light falls on its lower edge.
  image: picture(12, 16, `<rect x="-5" y="-7" width="10" height="14" rx="5" fill="#000" fill-opacity=".62"/><path d="M-5 2a5 5 0 0 0 10 0a5 5.8 0 0 1-10 0" fill="#fff" fill-opacity=".3"/>`),
};

/** The holes of a page as its background, near its inner edge: one for each row of pockets. `inner` is the distance of that edge from the spine. */
export const holesOn = (edge: "left" | "right", inner: number): CSSProperties => ({
  backgroundImage: HOLE.image,
  backgroundRepeat: "repeat-y",
  backgroundSize: `${HOLE.width}px calc(100% / 3)`,
  backgroundPosition: `${edge} ${holes - inner - HOLE.width / 2}px top`,
});
