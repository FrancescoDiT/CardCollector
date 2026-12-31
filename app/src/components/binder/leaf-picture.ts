import {
  FACES, alongFold, beyondFold, clamp, edgeOf, endsOf, flatMatrix, flatPart, flatPartMatrix, halfOf, heightOf, litPart, pageInStrip, shadowOf, stripInPage, stripMatrix,
  stripsOf, type Curl, type Place, type Point, type Strip,
} from "./curl.ts";
import { showArc, type Arc } from "./ring-arc.ts";

/** Side given to pieces that are then stretched, so their picture is drawn once. */
const BASE = 100;
/**
 * The shadow is drawn small and then stretched: it is blurred, so nothing is lost, and on a dense screen it takes little graphics memory. `margin` is the space
 * it needs around the pages to end softly, in pixels of the page.
 */
const SHADOW = { scale: 0.4, margin: 240 };
/** Strips lie a little one under the other, or a thin line shows between them. */
const OVERLAP = 1.7;
/** Free space around the picture of a page. The screen blends it with the edge, which stays smooth when it leans. */
const BLEED = 2;
/** The longest light along the fold, and the shortest one, near a corner. */
const GLOW = { longest: 400, shortest: 150 };

/**
 * Order of the pieces of one leaf, from the lowest. What is seen of its front goes under the leaves that left before, as it was in the pile. The rest goes over
 * them, as it will be on the other side.
 */
const UNDER = ["burn", "shine", "front", "ringBefore"] as const;
const OVER = ["shadow", "back", "ringAfter", "halo"] as const;
/** Between the two halves. The real pages and rings are far below. */
const MIDDLE = 10000;
const levelOf = (piece: (typeof UNDER)[number] | (typeof OVER)[number], order: number) => {
  const over = OVER.indexOf(piece as (typeof OVER)[number]);
  return over < 0 ? MIDDLE - (order + 1) * UNDER.length + UNDER.indexOf(piece as (typeof UNDER)[number]) : MIDDLE + order * OVER.length + over;
};

type Lamp = { page: HTMLElement; glow: HTMLElement; across: number };
type Piece = { outer: HTMLElement; inner: HTMLElement; shade: HTMLElement; copy: HTMLElement };
type Face = Strip["face"];

function box(className: string, parent?: HTMLElement) {
  const node = document.createElement("div");
  node.className = className;
  parent?.append(node);
  return node;
}

/** A still copy of a page, or of a part of it. The pictures of the cards are already in the cache. */
export function copyOf(node: Element) {
  const copy = node.cloneNode(true) as HTMLElement;
  // Effects that wait for the pointer cost time and show nothing here. So does the light that crosses a placeholder.
  copy.querySelectorAll("[aria-hidden].opacity-0").forEach((effect) => effect.remove());
  copy.querySelectorAll<HTMLElement>(".bone").forEach((bone) => (bone.style.animation = "none"));
  const real = node.querySelectorAll("img");
  copy.querySelectorAll("img").forEach((image, i) => {
    image.loading = "eager";
    image.decoding = "sync";
    // A picture that has just arrived appears slowly, and its copy would do it once more. It goes on from where the real one is.
    const [appears] = real[i]!.getAnimations();
    if (appears) image.style.animationDelay = `${-Number(appears.currentTime)}ms`;
    else image.style.animation = "none";
  });
  return copy;
}

/** Light on a strip that leans by `angle`, from -1 (dark) to 1 (bright). 0 is a page lying down. */
function lightOn(face: Face, angle: number, side: number) {
  // The lamp is above, a little to the left of the reader.
  const lamp = { x: -0.42 * side, z: 0.907 };
  const facing = face === "front" ? 1 : -1;
  const lit = Math.max(0, facing * (Math.cos(angle) * lamp.z - Math.sin(angle) * lamp.x));
  // Even in the shade the cards stay readable.
  return 0.58 + 0.42 * (lit / lamp.z) - 1;
}

type Look = {
  /** Strength of the light from the page below, from 0 to 1. */
  light: number;
  /** How far the shadow goes around the page, from 0 to 1. */
  spill: number;
  /** What is seen of the rings on each side of the page. */
  before: Arc | null;
  after: Arc | null;
  /** 0 when the page cannot be seen. */
  opacity: number;
};

/**
 * The picture of one page in the air. It is made of copies: the real pages stay where they are, below, and keep their links and their place in the document.
 */
export class LeafPicture {
  private pieces: Piece[];
  /** The part that the rings hold, once it no longer lies down. Only one side of it can be seen. */
  private flats: Record<Face, Omit<Piece, "inner">>;
  private lamps: Lamp[];
  private shadow: HTMLElement;
  private pen: CanvasRenderingContext2D;
  private rings: { before: HTMLElement; after: HTMLElement } | null = null;
  private all: HTMLElement[];

  /** Copies both sides of the page. `order` grows with every leaf that leaves after another. */
  constructor(host: HTMLElement, front: HTMLElement, back: HTMLElement, rings: HTMLElement | null, order: number) {
    const add = (className: string, piece: Parameters<typeof levelOf>[0]) => {
      const node = box(className, host);
      node.style.zIndex = String(levelOf(piece, order));
      return node;
    };
    const cornersOf = (page: HTMLElement) => getComputedStyle(page.firstElementChild ?? page).borderRadius;
    const faces = { front: { page: copyOf(front.firstElementChild ?? front), corners: cornersOf(front) }, back: { page: copyOf(back.firstElementChild ?? back), corners: cornersOf(back) } };

    // The light stays inside the page, round corners included.
    const lamp = (light: "burn" | "shine" | "halo", across: number): Lamp => {
      const page = add("curl-lamp", light);
      page.dataset.light = light;
      page.style.borderRadius = faces.front.corners;
      return { page, glow: box("curl-glow", page), across };
    };
    this.lamps = [lamp("burn", 150), lamp("shine", 64), lamp("halo", 150)];

    const sheetIn = (parent: HTMLElement, face: Face) => {
      const sheet = box("curl-sheet", parent);
      sheet.style.borderRadius = faces[face].corners;
      const copy = faces[face].page.cloneNode(true) as HTMLElement;
      sheet.append(copy);
      return { copy, shade: box("curl-shade", sheet) };
    };
    const flat = (face: Face) => {
      const outer = add("curl-flat", face);
      return { outer, ...sheetIn(outer, face) };
    };
    this.flats = { front: flat("front"), back: flat("back") };
    this.pieces = FACES.map((face) => {
      const outer = add("curl-strip", face);
      const inner = box("curl-page", outer);
      inner.style.padding = `${BLEED}px`;
      return { outer, inner, ...sheetIn(inner, face) };
    });

    this.shadow = add("curl-shadow", "shadow");
    this.shadow.style.borderRadius = faces.front.corners;
    const canvas = document.createElement("canvas");
    this.shadow.append(canvas);
    this.pen = canvas.getContext("2d")!;

    if (rings) {
      const copy = (piece: "ringBefore" | "ringAfter") => {
        const node = rings.cloneNode(true) as HTMLElement;
        node.style.zIndex = String(levelOf(piece, order));
        host.append(node);
        return node;
      };
      this.rings = { before: copy("ringBefore"), after: copy("ringAfter") };
    }
    this.all = [...[...Object.values(this.flats), ...this.pieces].map((piece) => piece.outer), ...this.lamps.map(({ page }) => page), this.shadow, ...(this.rings ? Object.values(this.rings) : [])];
  }

  /** One of the things on the page changed: its copies change too. */
  refresh(face: Face, index: number, thing: Element) {
    const copy = copyOf(thing);
    [this.flats[face], ...this.pieces.filter((_, i) => FACES[i] === face)].forEach((piece) => piece.copy.children[index]?.replaceWith(copy.cloneNode(true)));
  }

  remove() {
    this.all.forEach((node) => node.remove());
  }

  /** Gives back the part of the real page that is still seen, as a clip path. */
  draw(curl: Curl, place: Place, { light, spill, before, after, opacity }: Look) {
    const beyond = beyondFold(curl, place);
    const strips = stripsOf(curl, place, BLEED);
    const half = halfOf(place);

    this.pieces.forEach(({ outer, inner, shade }, i) => {
      const strip = strips[i]!;
      outer.style.display = strip.shown ? "" : "none";
      if (!strip.shown) return;
      outer.style.width = `${(strip.width + OVERLAP).toFixed(2)}px`;
      outer.style.height = `${half * 2}px`;
      outer.style.transform = stripMatrix(strip, curl, place);
      outer.style.opacity = opacity.toFixed(3);
      const page = pageInStrip(strip.face, strip.start, curl, place);
      inner.style.width = `${place.width + BLEED * 2}px`;
      inner.style.height = `${place.height + BLEED * 2}px`;
      // The free space comes before the corner of the page.
      inner.style.transform = `${flatMatrix(page)} translate(-${BLEED}px, -${BLEED}px)`;

      const [a, b, c, d, e, f] = stripInPage(page);
      const across = (strip.width + 4) / BASE;
      const along = (half * 2) / BASE;
      shade.style.transform = flatMatrix([a * across, b * across, c * along, d * along, e - 2 * a, f - 2 * b]);
      const [near, far] = strip.sides;
      const shaded = (angle: number) => ink(lightOn(strip.face, curl.rise + angle, place.side));
      // Where the roll stands upright its edge is lit by the page below.
      const lit = (angle: number) => tint(strip.face === "back" ? light * Math.sin(curl.rise + angle) ** 3 : 0);
      shade.style.backgroundImage = `linear-gradient(90deg, ${lit(near)}, ${lit(far)}), linear-gradient(90deg, ${shaded(near)}, ${shaded(far)})`;
    });

    const seen = curl.rise === 0 ? null : curl.rise < Math.PI / 2 ? "front" : "back";
    for (const face of ["front", "back"] as const) {
      const { outer, shade } = this.flats[face];
      outer.style.display = face === seen ? "" : "none";
      if (face !== seen) continue;
      outer.style.width = `${place.width}px`;
      outer.style.height = `${place.height}px`;
      outer.style.transform = flatPartMatrix(face, curl, place);
      outer.style.clipPath = flatPart(face, curl, place);
      outer.style.opacity = opacity.toFixed(3);
      shade.style.backgroundColor = ink(lightOn(face, curl.rise, place.side));
    }

    // The shadow gets wider and paler as the page rises, and goes away as it lies down.
    const height = heightOf(strips, curl);
    this.shadow.style.opacity = ((opacity * 0.7 * Math.min(1, height / 12)) / (1 + height / 220)).toFixed(3);
    this.drawShadow(curl, place, 4 + height * 0.09, SHADOW.margin * spill);

    // The light comes out along the edge of the roll, strongest on the row of the pointer. Near a corner it is as short as the fold.
    const [low, high] = endsOf(curl, place);
    const length = Math.min(high - low, clamp(2 * Math.min(-low, high), GLOW.shortest, GLOW.longest));
    const middle = clamp(0, low + length / 2, high - length / 2);
    this.lamps.forEach(({ page, glow, across }) => {
      page.style.left = `${place.left}px`;
      page.style.top = `${place.top}px`;
      page.style.width = `${place.width}px`;
      page.style.height = `${place.height}px`;
      page.style.opacity = length > 0 ? light.toFixed(3) : "0";
      const halo = page.dataset.light === "halo";
      const width = Math.min(across, beyond * 1.2);
      const m = alongFold(curl, place, BASE, { start: edgeOf(curl, place) * 0.9 - (halo ? width / 2 : 0), width, middle, length });
      glow.style.transform = flatMatrix([m[0], m[1], m[2], m[3], m[4] - place.left, m[5] - place.top]);
    });
    if (this.rings) {
      showArc(this.rings.before, before, place.side);
      showArc(this.rings.after, after, place.side);
    }
    return seen ? "inset(50%)" : flatPart("front", curl, place);
  }

  /** The shadow goes `out` pixels around the page. At 0 it stays on the paper, round corners included. */
  private drawShadow(curl: Curl, place: Place, blur: number, out: number) {
    const { pen, shadow } = this;
    const { scale, margin } = SHADOW;
    const { side, left, top, width, height, eye } = place;
    // The canvas covers the open pages and the margin.
    const [wide, high] = [(eye.x + margin) * 2, (eye.y + margin) * 2];
    // Towards the spine it has no end: it also falls on the facing page.
    const from = side > 0 ? -margin : left - out;
    const to = side > 0 ? left + width + out : wide - margin;
    shadow.style.left = `${from}px`;
    shadow.style.top = `${top - out}px`;
    shadow.style.width = `${to - from}px`;
    shadow.style.height = `${height + out * 2}px`;
    pen.canvas.style.left = `${-margin - from}px`;
    pen.canvas.style.top = `${-margin - top + out}px`;
    pen.canvas.style.width = `${wide}px`;
    pen.canvas.style.height = `${high}px`;

    // A new size, even the same one, also wipes the canvas.
    pen.canvas.width = Math.ceil(wide * scale);
    pen.canvas.height = Math.ceil(high * scale);
    pen.scale(scale, scale);
    pen.translate(margin, margin);
    const free = new Path2D();
    free.rect(-margin, -margin, wide, high);
    free.addPath(pathOf(litPart(curl, place)));
    pen.clip(free, "evenodd");
    // Only the shadow is wanted, so what casts it stays far out of the canvas. The offset and the blur do not follow the scale.
    const away = wide * 2;
    pen.translate(-away, 0);
    pen.shadowOffsetX = away * scale;
    pen.shadowBlur = blur * 2 * scale;
    pen.shadowColor = "black";
    pen.fill(pathOf(shadowOf(curl, place)));
  }
}

const pathOf = (points: Point[]) => new Path2D(`M${points.join("L")}Z`);

const ink = (light: number) => (light < 0 ? `rgb(0 0 0 / ${(-light * 0.72).toFixed(3)})` : `rgb(255 255 255 / ${(light * 0.5).toFixed(3)})`);
const tint = (strength: number) => `color-mix(in oklch, var(--page-light) ${(strength * 70).toFixed(1)}%, transparent)`;
