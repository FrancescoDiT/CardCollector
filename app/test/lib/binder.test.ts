import { expect, test } from "vitest";
import { endsOf, flatPartMatrix, liftedBy, RING, turned, type Place, type Side } from "@/components/binder/curl.ts";
import { neighbour, POCKETS } from "@/components/binder/pockets.ts";

/** A page of a binder on a wide screen, as big as in the browser. The cover between two pages is 12 pixels wide. */
const page = (side: Side): Place => ({ side, spine: 467, holes: RING.holes, left: side > 0 ? 473 : 0, top: 0, width: 461, height: 601, eye: { x: 467, y: 300 } });
const inner = 6; // from the spine to the page
const curls = ([1, -1] as const).flatMap((side) =>
  [0, 60, 300, 540, 601].flatMap((row) => Array.from({ length: 51 }, (_, i) => ({ place: page(side), p: i / 50, curl: turned(liftedBy(1, row, page(side)), i / 50, page(side)) }))));

test("the fold never reaches the holes, wherever the page was lifted: a page cannot come off its rings", () => {
  for (const { place, curl } of curls) {
    const nearest = Math.min(...endsOf(curl, place).map((along) => curl.from + (along * curl.tilt) / Math.hypot(1, curl.tilt)));
    expect(nearest).toBeGreaterThanOrEqual(inner);
    if (curl.rise > 0) expect(nearest).toBeGreaterThan(RING.holes);
  }
});

test("a page starts flat, only goes forward, and lies flat on the other side", () => {
  for (const side of [1, -1] as const) {
    const way = curls.filter(({ place }) => place.side === side).slice(0, 51).map(({ curl }) => curl.rise);
    expect(way).toEqual([...way].sort((a, b) => a - b));
    expect(way.at(-1)).toBeCloseTo(Math.PI);
    const { curl, place } = curls.filter((one) => one.place.side === side)[50]!;
    expect(curl.bend).toBeCloseTo(0);
    // Its back is there without a turn, a mirror or another size, where the facing page is.
    const [a, b, , , c, d] = flatPartMatrix("back", curl, place).match(/-?[\d.e-]+/g)!.slice(1).map(Number);
    expect([a, b, c, d].map((n) => Math.round(n! * 1000))).toEqual([1000, 0, 0, 1000]);
  }
});

test("the keys go from pocket to pocket and over to the next page", () => {
  const go = (index: number, ...keys: string[]) => keys.reduce((at, key) => neighbour(at, key, 2) ?? at, index);
  expect(go(0, "ArrowRight", "ArrowRight", "ArrowDown")).toBe(5);
  expect(go(5, "ArrowRight")).toBe(POCKETS + 3); // the same row
  expect(go(POCKETS + 3, "ArrowLeft")).toBe(5);
  expect([go(1, "ArrowUp"), go(7, "ArrowDown")]).toEqual([1, 7]);
  expect(go(4, "PageDown", "PageDown", "PageUp")).toBe(4 + 2 * POCKETS);
  expect(neighbour(4, "Tab", 2)).toBeNull();
});
