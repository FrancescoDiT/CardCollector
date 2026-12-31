/**
 * The shape of a binder page that lifts and turns. The page is bent round a cylinder, as soft plastic does: one part is still flat, one goes round the roll,
 * the last one has already gone over. The roll is cut in narrow strips, and each strip gets one CSS matrix, so the browser only moves pictures.
 *
 * The flat part has the holes. At first it lies down, then it goes round the spine with its holes on the rings, and carries the roll with it.
 *
 * Three measures are used on a page: `u` is the distance from the spine, towards the outer edge, `v` goes down from the top, and `w` goes away from the flat
 * part. A page on the left is the mirror of one on the right, so the same numbers work for both.
 */

/** 1 is the page on the right, that goes forward. -1 is the one on the left. */
export type Side = -1 | 1;

/** The rings that hold the pages: distance of the holes from the spine, and thickness of the metal, in pixels. */
export const RING = { holes: 20, metal: 6.5 };

export type Curl = {
  /** Where the page starts to lift: distance from the spine on the row `at`. */
  from: number;
  /** Row of the pointer. */
  at: number;
  /** Lean of the fold. 0 is parallel to the spine, above 0 the top comes off first. */
  tilt: number;
  /** Radius of the roll. */
  radius: number;
  /** How far the page goes round the roll, in radians. PI is folded back on itself. */
  bend: number;
  /** How far the flat part has gone round the spine, in radians. 0 is where the page comes from, PI is the other side. */
  rise: number;
};

/** Position of the page that moves, inside the element that holds the pages. */
export type Place = {
  side: Side;
  /** Horizontal position of the spine, below the middle of the rings. */
  spine: number;
  /** Distance of the holes from the spine. 0 when there are no rings. */
  holes: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** The point the reader looks at from above. */
  eye: { x: number; y: number };
};

/** A point in the same element, in pixels. */
export type Point = [x: number, y: number];

type Face = "front" | "back";

export type Strip = {
  face: Face;
  /** False when nothing of it can be seen. */
  shown: boolean;
  /** Part of the page, measured from the fold. */
  start: number;
  width: number;
  /** Where the strip starts, measured from the fold: along the flat part, and away from it. */
  x: number;
  w: number;
  /** Angle from the flat part. */
  angle: number;
  /** A flat strip is a little shorter than the piece of roll it stands for. */
  stretch: number;
  /** Angle of the roll at its two sides, for the light. */
  sides: [number, number];
};

const FRONTS = 4;
const BACKS = 6;
/** The part that has already gone over sags a little instead of being a board. */
const TAILS = 3;
const SAG = 0.22;
/** Distance of the eye. A smaller number makes a lifted page look larger. */
const EYE = 2300;

/** Which side of the page each strip shows. It never changes, so its content is copied once. */
export const FACES: Face[] = [...Array<Face>(FRONTS).fill("front"), ...Array<Face>(BACKS + TAILS).fill("back")];

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Distance of the outer edge of the page from the spine. */
const reachOf = ({ side, spine, left, width }: Place) => (side > 0 ? left + width - spine : spine - left);
/** Distance of its inner edge. */
const innerOf = (place: Place) => reachOf(place) - place.width;

/** Where a line of the page ends up when it is `start` pixels beyond the fold: along the flat part, and away from it. */
function lifted(start: number, { radius, bend }: Curl) {
  if (start < 0) return { x: start, w: 0 };
  const angle = Math.min(bend, start / Math.max(radius, 0.001));
  const rest = Math.max(0, start - radius * bend);
  return {
    x: radius * Math.sin(angle) + rest * Math.cos(bend),
    w: radius * (1 - Math.cos(angle)) + rest * Math.sin(bend),
  };
}

/** A point of the page seen from above, before the eye: across the spine, and above the pages that lie down. */
const raised = (u: number, w: number, { rise }: Curl) => ({ x: u * Math.cos(rise) - w * Math.sin(rise), z: u * Math.sin(rise) + w * Math.cos(rise) });

/** Up to this angle of the roll the front of the page is seen, then its back. */
const uprightOf = (curl: Curl) => clamp(Math.atan2(Math.cos(curl.rise), axesOf(curl).n.u * Math.sin(curl.rise)), 0, curl.bend);

/** The strips of a curl, from the fold to the outer edge of the page and `margin` pixels beyond it. */
export function stripsOf(curl: Curl, place: Place, margin: number): Strip[] {
  const { radius, bend, rise } = curl;
  const upright = uprightOf(curl);
  const roll = (face: Face, a: number, b: number): Strip => {
    const half = (b - a) / 2;
    return {
      face,
      shown: b > a,
      start: radius * a,
      width: radius * (b - a),
      ...lifted(radius * a, curl),
      angle: a + half,
      stretch: half > 0.001 ? Math.sin(half) / half : 1,
      sides: [a, b],
    };
  };
  const strips = [
    ...Array.from({ length: FRONTS }, (_, i) => roll("front", (upright * i) / FRONTS, (upright * (i + 1)) / FRONTS)),
    ...Array.from({ length: BACKS }, (_, i) => roll("back", mix(upright, bend, i / BACKS), mix(upright, bend, (i + 1) / BACKS))),
  ];

  let start = radius * bend;
  let { x, w } = lifted(start, curl);
  const width = Math.max(1, (Math.max(0, beyondFold(curl, place)) + margin - start) / TAILS);
  // The sag disappears as the page gets flat, or the edge would go through the page below.
  const sag = SAG * Math.sin(rise + bend);
  for (let i = 0; i < TAILS; i++) {
    const angle = bend + sag * (i / TAILS);
    strips.push({ face: "back", shown: true, start, width, x, w, angle, stretch: 1, sides: [angle, angle + sag / TAILS] });
    start += width;
    x += width * Math.cos(angle);
    w += width * Math.sin(angle);
  }
  return strips;
}

/** How high the outer edge is above the pages that lie down. */
export function heightOf(strips: Strip[], curl: Curl) {
  const { x, w } = strips.at(-1)!;
  return raised(curl.from + x, w, curl).z;
}

const short = (n: number) => +n.toFixed(4);
const fine = (n: number) => +n.toFixed(8);

/** Directions on the page: `n` crosses the fold towards the outer edge, `t` goes along it. */
function axesOf({ tilt }: Pick<Curl, "tilt">) {
  const size = Math.hypot(1, tilt);
  return { n: { u: 1 / size, v: -tilt / size }, t: { u: tilt / size, v: 1 / size } };
}

/** Half the length of a strip: enough to cover the page at any lean. */
export const halfOf = ({ width, height }: Place) => Math.ceil(width + height);

type Direction = [u: number, v: number, w: number];

/** Puts a flat piece in space and looks at it from above: its two sides, and its first corner. */
function pieceMatrix(across: Direction, along: Direction, corner: Direction, curl: Curl, { side, spine, eye }: Place) {
  const column = ([u, v, w]: Direction, point: 0 | 1) => {
    const { x, z } = raised(u, w, curl);
    return [short(spine * point + side * x - (eye.x * z) / EYE), short(v - (eye.y * z) / EYE), 0, fine(point - z / EYE)].join();
  };
  return `matrix3d(${[column(across, 0), column(along, 0), "0,0,1,0", column(corner, 1)].join()})`;
}

/** Where a strip is. */
export function stripMatrix(strip: Strip, curl: Curl, place: Place) {
  const { n, t } = axesOf(curl);
  const half = halfOf(place);
  const flat = Math.cos(strip.angle) * strip.stretch;
  return pieceMatrix(
    [n.u * flat, n.v * flat, Math.sin(strip.angle) * strip.stretch],
    [t.u, t.v, 0],
    [curl.from + n.u * strip.x - t.u * half, curl.at + n.v * strip.x - t.v * half, strip.w],
    curl,
    place,
  );
}

type Flat = [a: number, b: number, c: number, d: number, e: number, f: number];
export const flatMatrix = (m: Flat) => `matrix(${m.map(short).join()})`;

/** Where the left edge of a picture of the page is, and which way it goes. The back of a page is its mirror: it lies there once it has turned. */
function pictureOf(face: Face, { side, spine, left, width }: Place) {
  const way = face === "back" ? -side : side;
  const at = face === "back" ? 2 * spine - left - width : left;
  return { way, edge: way * (at - spine) };
}

/** Puts the picture of the page inside a strip. */
export function pageInStrip(face: Face, start: number, curl: Curl, place: Place): Flat {
  const { n, t } = axesOf(curl);
  const { way, edge } = pictureOf(face, place);
  const u = edge - curl.from;
  const v = place.top - curl.at;
  return [n.u * way, t.u * way, n.v, t.v, n.u * u + n.v * v - start, t.u * u + t.v * v + halfOf(place)];
}

/** Undoes `pageInStrip`, which only turns, mirrors and moves. */
export function stripInPage([a, b, c, d, e, f]: Flat): Flat {
  return [a, c, b, d, -(a * e + b * f), -(c * e + d * f)];
}

/** A square of side `size` laid flat along the fold, stretched to `width` across it and `length` along it. */
export function alongFold(curl: Curl, place: Place, size: number, { start, width, middle, length }: { start: number; width: number; middle: number; length: number }): Flat {
  const { n, t } = axesOf(curl);
  const { side, spine } = place;
  const across = width / size;
  const along = length / size;
  const first = middle - length / 2;
  return [
    side * n.u * across,
    n.v * across,
    side * t.u * along,
    t.v * along,
    spine + side * (curl.from + n.u * start + t.u * first),
    curl.at + n.v * start + t.v * first,
  ];
}

/** The two ends of the fold on the page, measured along it from the row of the pointer. */
export function endsOf(curl: Curl, place: Place): [number, number] {
  const { t } = axesOf(curl);
  let low = (place.top - curl.at) / t.v;
  let high = (place.top + place.height - curl.at) / t.v;
  if (t.u !== 0) {
    // A fold that leans goes out of the page on its outer side.
    const out = (reachOf(place) - curl.from) / t.u;
    if (t.u > 0) high = Math.min(high, out);
    else low = Math.max(low, out);
  }
  return [low, high];
}

/** How far the page goes beyond the fold, at the corner that is farthest from it. */
export function beyondFold(curl: Curl, place: Place) {
  const { n } = axesOf(curl);
  const row = n.v > 0 ? place.top + place.height : place.top;
  return (reachOf(place) - curl.from) * n.u + (row - curl.at) * n.v;
}

/** Distance from the fold of the line where the page stands upright. Seen from above, the page ends there. */
export function edgeOf(curl: Curl, place: Place) {
  const { x, w } = lifted(curl.radius * uprightOf(curl), curl);
  return (curl.rise > Math.PI / 2 ? raised(innerOf(place), 0, curl).x : raised(curl.from + x, w, curl).x) - curl.from;
}

/** The flat part, as a clip path on a picture of the page. It ends just under the roll, or a thin line shows between the two. */
export function flatPart(face: Face, curl: Curl, place: Place) {
  const { way, edge } = pictureOf(face, place);
  const { top, height } = place;
  const cut = (row: number) => way * (curl.from + curl.tilt * (top + row - curl.at) + 0.8 - edge);
  const inner = way * (innerOf(place) - 40 - edge);
  const points: Point[] = [
    [inner, -40],
    [cut(-40), -40],
    [cut(height + 40), height + 40],
    [inner, height + 40],
  ];
  return `polygon(${points.map(([x, y]) => `${short(x)}px ${short(y)}px`).join()})`;
}

/** Where a picture of the page is, so that its flat part goes round the spine. */
export function flatPartMatrix(face: Face, curl: Curl, place: Place) {
  const { way, edge } = pictureOf(face, place);
  return pieceMatrix([way, 0, 0], [0, 1, 0], [edge, place.top, 0], curl, place);
}

/** The part of the page beyond the roll, up to very far from it: there is the light from below, and no shadow. */
export function litPart(curl: Curl, place: Place): Point[] {
  const { side, spine, top, height } = place;
  const edge = (row: number) => spine + side * (curl.from + edgeOf(curl, place) * 0.8 + curl.tilt * (row - curl.at));
  const far = spine + side * 1e4;
  const bottom = top + height;
  return [[edge(top), top], [far, top], [far, bottom], [edge(bottom), bottom]];
}

/** Points taken on each side of the lifted part, to follow the roll. */
const STEPS = 8;

/** The shadow of the part that has gone over, on the pages below and on the rest of its own page. */
export function shadowOf(curl: Curl, place: Place): Point[] {
  const { n } = axesOf(curl);
  const { side, spine, top, width, height } = place;
  const reach = reachOf(place);
  const whole = curl.rise > Math.PI / 2;
  const beyond = (u: number, v: number) => (u - curl.from) * n.u + (v - curl.at) * n.v;
  const corners: Point[] = [
    [reach - width, top],
    [reach, top],
    [reach, top + height],
    [reach - width, top + height],
  ];
  const points: Point[] = [];
  corners.forEach(([u, v], i) => {
    const [u2, v2] = corners[(i + 1) % corners.length]!;
    const a = beyond(u, v);
    const b = beyond(u2, v2);
    if (a <= 0 && b <= 0 && !whole) return;
    // Only the piece of this side that is beyond the fold.
    const first = a < 0 && !whole ? a / (a - b) : 0;
    const last = b < 0 && !whole ? a / (a - b) : 1;
    for (let step = 0; step <= STEPS; step++) {
      const t = mix(first, last, step / STEPS);
      const start = mix(a, b, t);
      const { x, w } = lifted(start, curl);
      const { x: across, z } = raised(mix(u, u2, t) + n.u * (x - start), w, curl);
      const down = mix(v, v2, t) + n.v * (x - start);
      // The light comes from the page below, so the shadow falls towards the spine.
      points.push([spine + side * (across - z * 0.24), down + z * 0.28]);
    }
  });
  return points;
}

/** The flat part never gets shorter than this beyond the holes. */
const HELD = 16;

/** Leans the fold only as far as the rings allow: the page cannot come off them. */
function heldByRings(curl: Curl, place: Place): Curl {
  const room = Math.max(0, curl.from - innerOf(place));
  const above = Math.max(1, curl.at - place.top);
  const below = Math.max(1, place.top + place.height - curl.at);
  // Above 0 the fold is nearer to the spine at the top, below 0 at the bottom.
  const tilt = clamp(curl.tilt, -room / below, room / above);
  return tilt === curl.tilt ? curl : { ...curl, tilt };
}

// ---------- movement ----------

/** The width of a page the lengths below were chosen on. */
const PAGE_WIDTH = 460;
/** How far a lifted page goes round. Not all the way: some light comes out from below. */
const LIFTED_BEND = 2.72;

/** The page as a pointer on the row `at` lifts it. At 0 it lies down, at 1 it is well open. */
export function liftedBy(lift: number, at: number, place: Place): Curl {
  const unit = clamp(place.width / PAGE_WIDTH, 0.6, 1.1);
  // From -1 on the first row to 1 on the last one. Near a corner the fold leans more, and is deeper.
  const height = clamp(((at - place.top) / place.height) * 2 - 1, -1, 1);
  const tilt = -0.72 * height;
  // A fold that leans starts from the nearest corner: at 0 it only touches it.
  const corner = Math.abs(tilt) * (height > 0 ? place.top + place.height - at : at - place.top);
  const depth = mix(-corner, 72 * unit * (1 + 0.5 * Math.abs(height) ** 1.5), lift);
  return heldByRings({ from: reachOf(place) - depth, at, tilt, radius: (9 + 5 * Math.min(1, lift)) * unit, bend: LIFTED_BEND, rise: 0 }, place);
}

/** The page on its way to the other side, with `p` from 0 to 1 at a steady pace. At 1 it lies down there. */
export function turned(start: Curl, p: number, place: Place): Curl {
  const unit = place.width / PAGE_WIDTH;
  // First the outer part goes over, then the holes climb the rings and go down on the other side.
  const rise = Math.PI * smooth((p - 0.2) / 0.8);
  // Where the outer part points. In the middle of the turn the page stands up, on a wide roll. Then the roll opens, until the page is flat.
  const over = p < 0.45 ? mix(start.bend, 2.05, smooth(p / 0.45)) : mix(2.05, Math.PI, smooth((p - 0.45) / 0.55));
  const bend = Math.max(0, over - rise);
  return heldByRings(
    {
      from: mix(start.from, Math.max(innerOf(place), place.holes) + HELD, smooth(p / 0.6)),
      at: start.at,
      tilt: start.tilt * (1 - smooth(p / 0.6)),
      radius: mix(start.radius, (192 * unit) / Math.max(bend, 0.01), smooth(p / 0.4)),
      bend,
      rise,
    },
    place,
  );
}
