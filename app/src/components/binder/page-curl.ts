import { calm } from "@/lib/calm.ts";
import { RING, clamp, liftedBy, mix, smooth, turned, type Place, type Side } from "./curl.ts";
import { LeafPicture } from "./leaf-picture.ts";
import { spring, type Leaf } from "./leaf.ts";
import { showRest, type Arc } from "./ring-arc.ts";

/** Distances from the outer edge of the page, in pixels. The page lifts at `enter` and stays lifted until `leave`. It also counts `outside` the binder. */
const HOVER = { enter: 24, leave: 54, outside: 14 };
/** A card is held by its middle, so the edge is wider. On a phone it must not cover the outer cards. */
const HOLDING = { enter: 46, leave: 70, outside: 56 };

/** Time a held card stays on the edge before the page turns. The next pages need less. */
const WAIT_MS = 650;
const WAIT_AGAIN_MS = 300;

/** Time of a page that turns alone. When others wait behind it they all go faster, so none has to be cut short. */
const TURN_MS = 900;
const FASTER = 0.35;
/** A page leaves with a push, or the click seems to arrive late. */
const PUSH = 1.8;
/** Part of its way that a page has done when the next one may leave: after a click, with a key that stays down, or under a pointer that only stays there. */
const APART = 0.12;
const APART_AGAIN = 0.3;
const CLEAR = 0.5;
/** A page that comes back starts to close on the last part of its way. Later, it would stop for a moment before it closes. */
const CLOSING = 0.2;
/** Pages in the air together. The others wait for their turn. */
const MOST = 5;
/** `go` turns the pages one by one up to this distance. Farther ones change at once. */
const FAR = 4;

/** The app has this long to show the pages it was asked for. */
const PATIENCE_MS = 600;

/** The pages on screen, as React has just drawn them. */
type PagesNow = {
  /** The page on the left, or the only one. */
  first: number;
  /** 2 when two facing pages are on screen, 1 when there is only one. */
  span: 1 | 2;
  pages: number;
};

/** Which pages React has to keep on screen, besides the ones it shows. */
export type Air = {
  /** First page of the ones that lie below, where the pages in the air come from. */
  still: number;
  /** First page if all of them were on the other side. */
  reach: number;
};

type Pointer = { gap: number; row: number; side: Side; holding: boolean; open: boolean };

/** The pages around the one that leaves `first`: its two faces, what it uncovers and what it is going to cover. */
function around(first: number, side: Side, span: 1 | 2) {
  if (span === 1) return { front: first, back: "back", under: first + side, covered: null };
  if (side > 0) return { front: first + 1, back: first + 2, under: first + 3, covered: first };
  return { front: first, back: first - 1, under: first - 2, covered: first + 1 };
}

/**
 * Lifts the page near the pointer, and turns it. React draws the pages and says which ones are open. This class moves them by hand, because a new render for
 * every frame would be too slow.
 *
 * A page that has left always lands. Another click sends the next page after it, or calls it back. The pages in the air all come from the same side.
 */
export class PageCurl {
  private root: HTMLElement | null = null;
  private host: HTMLElement | null = null;
  private now: PagesNow = { first: 0, span: 2, pages: 0 };

  /** First page on screen if every page in the air went back. */
  private still = 0;
  /** First page on screen when they have all landed. */
  private goal = 0;
  /** From the one that left first to the last one. */
  private leaves: Leaf[] = [];
  private pace = 1;

  private pointer: Pointer | null = null;
  /** Last position of the pointer on the screen. */
  private seen: { x: number; y: number; holding: boolean } | null = null;
  private waited = 0;
  /** Pages turned by a held card that never left the edge. */
  private streak = 0;
  /** How long the pages have waited for React. */
  private late = 0;

  private frame = 0;
  private time = 0;
  /** The style written on each real page. */
  private styles = new WeakMap<HTMLElement, string>();

  private onTurn: (first: number) => void = () => {};
  private onAir: (air: Air) => void = () => {};
  private told: Air = { still: 0, reach: 0 };

  // ---------- from outside ----------

  /** `sheets` holds the real pages, `host` the copies that move. Both are inside `root`. */
  attach(root: HTMLElement, sheets: HTMLElement, host: HTMLElement) {
    this.root = root;
    this.host = host;
    const changes = new MutationObserver((records) => this.copyAgain(records.map(({ target }) => target)));
    changes.observe(sheets, { subtree: true, childList: true, characterData: true, attributeFilter: ["class", "src"] });
    const size = new ResizeObserver(() => {
      this.leaves.forEach((leaf) => (leaf.place = this.measure(leaf.from, leaf.side) ?? leaf.place));
      this.wake();
    });
    size.observe(root);
    // The pages can move below a pointer that stays still.
    const moved = () => this.seen && this.point(this.seen.x, this.seen.y, this.seen.holding);
    window.addEventListener("scroll", moved, { passive: true, capture: true });
    window.addEventListener("resize", moved);
    return () => {
      changes.disconnect();
      size.disconnect();
      window.removeEventListener("scroll", moved, { capture: true });
      window.removeEventListener("resize", moved);
      this.layDown(this.goal);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.root = null;
      this.host = null;
    };
  }

  /**
   * Called when React has drawn other pages, before the browser paints. `onTurn` asks for other pages. `onAir` tells which ones are still seen around the ones
   * in the air.
   */
  sync(now: PagesNow, onTurn: (first: number) => void, onAir: (air: Air) => void) {
    const was = this.now;
    this.now = now;
    this.onTurn = onTurn;
    this.onAir = onAir;
    this.late = 0;
    // React may answer late, and one page at a time. Any other page was opened by the app, and nothing turns.
    const way = Math.sign(this.goal - was.first);
    const asked = now.first === was.first || ((now.first - was.first) * way > 0 && (this.goal - now.first) * way >= 0);
    if (now.span !== was.span || !asked) this.layDown(now.first);
    // The new pages are dressed before the browser shows them.
    if (this.leaves.length > 0 || this.goal !== this.still) {
      this.move(0);
      this.paint();
    }
    this.wake();
  }

  /** Where the pointer is on the screen. Gives back the edge it is on, 0 for none. */
  point(x: number, y: number, holding: boolean): Side | 0 {
    // While a card is held, the pointer alone says nothing.
    if (!this.root || (this.seen?.holding && !holding)) return 0;
    this.seen = { x, y, holding };
    const area = this.root.getBoundingClientRect();
    const side: Side = area.right - x < x - area.left ? 1 : -1;
    const gap = side > 0 ? area.right - x : x - area.left;
    const row = y - area.top;
    const near = row > -HOVER.outside && row < area.height + HOVER.outside && gap > -(holding ? HOLDING : HOVER).outside;
    if (!near || !this.has(side)) {
      this.setPointer(null);
      return 0;
    }
    const open = gap < this.limit(holding, this.pointer?.side === side && this.pointer.open);
    this.setPointer({ gap, row: clamp(row, 0, area.height), side, holding, open });
    return open ? side : 0;
  }

  /** The pointer went away, or the card was put down. */
  leave() {
    this.seen = null;
    this.setPointer(null);
  }

  /** The mouse went out of the pages. A held card goes on, because it also counts outside. */
  leaveHover() {
    if (!this.seen?.holding) this.leave();
  }

  /** Turns the page on one side. With `again`, for a key that stays down, it goes as fast as the pages do. */
  turn(side: Side, again = false) {
    if (!this.has(side)) return;
    const last = this.leaves.at(-1);
    const started = this.goal === this.still + (last ? last.side * this.leaves.filter(({ p }) => p > 0).length * this.now.span : 0);
    if (again && !(started && (!last || last.p === 0 || last.p > APART_AGAIN))) return;
    this.ask(this.goal + side * this.now.span);
  }

  /** Goes to other pages, turning the ones in between. */
  go(first: number) {
    if (first === this.goal) return;
    if (this.distance(first) > FAR) this.layDown(first);
    this.ask(first);
  }

  // ---------- what is asked ----------

  private ask(first: number) {
    this.goal = first;
    if (calm()) this.layDown(first);
    this.waited = 0;
    // The next page lifts under a mouse that stays where it is, so the same place goes on turning pages. A held card has to be on the very edge again.
    if (this.pointer) {
      const { side, gap, holding, open } = this.pointer;
      this.setPointer({ ...this.pointer, open: this.has(side) && gap < this.limit(holding, open && !holding) });
    }
    this.wake();
    this.onTurn(first);
  }

  /** A page is on its way, and not only lifted by the pointer. */
  isTurning() {
    return this.goal !== this.still || this.leaves.some(({ p }) => p > 0);
  }

  private has(side: Side) {
    const first = this.goal + side * this.now.span;
    return first >= 0 && first < this.now.pages;
  }

  /** Pages to turn between the ones that lie below and `first`. */
  private distance(first: number) {
    return Math.abs(first - this.still) / this.now.span;
  }

  private limit(holding: boolean, open: boolean) {
    if (!holding) return open ? HOVER.leave : HOVER.enter;
    const width = this.root!.offsetWidth / this.now.span;
    return open ? Math.min(HOLDING.leave, width * 0.15) : Math.min(HOLDING.enter, width * 0.1);
  }

  private setPointer(pointer: Pointer | null) {
    const was = this.pointer;
    if (!was && !pointer) return;
    this.pointer = pointer;
    if (was?.open !== pointer?.open || was?.side !== pointer?.side) {
      this.waited = 0;
      this.streak = 0;
    }
    this.markEdge();
    this.wake();
  }

  /** The invisible edge is wider while a page is up: a click on what lifts turns it, and a second quick click does not open a card. */
  private markEdge() {
    this.root?.toggleAttribute("data-lifted", this.pointer?.open || this.isTurning());
  }

  // ---------- movement ----------

  private wake() {
    if (this.frame !== 0 || !this.root) return;
    this.time = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (time: number) => {
    const ms = this.time === 0 ? 16 : Math.min(40, time - this.time);
    this.time = time;
    this.frame = 0;
    const busy = this.move(ms);
    // Once for each frame. React answers in between, and the same shadow drawn twice made a quick click wait for the graphics card.
    this.leaves.forEach((leaf) => (leaf.clip = null));
    this.markEdge();
    this.paint();
    if (busy && this.frame === 0) this.frame = requestAnimationFrame(this.tick);
  };

  /** The side the pages come from, 0 when none is needed, and how many of them go to the other side, counted from the first one in the air. */
  private due(): [side: Side | 0, due: number] {
    const side = this.leaves.at(0)?.side ?? (Math.sign(this.goal - this.still) as Side | 0);
    return [side, side === 0 ? 0 : ((this.goal - this.still) * side) / this.now.span];
  }

  /** Moves every page by `ms`. True while something still moves or waits. */
  private move(ms: number) {
    const { leaves } = this;
    const [side, due] = this.due();
    const pointer = this.pointer?.open && this.has(this.pointer.side) ? this.pointer : null;
    const others = Math.max(1, Math.abs(due), leaves.filter(({ p }) => p > 0).length) - 1;
    this.pace = mix(1 + FASTER * others, this.pace, Math.exp(-ms / 120));

    let busy = false;
    leaves.forEach((leaf, i) => {
      const goes = i < due;
      if (goes || leaf.p > 0) {
        leaf.way = leaf.p === 0 ? PUSH : mix(goes ? 1 : -1, leaf.way, Math.exp(-ms / 70));
        const p = clamp(leaf.p + (leaf.way * this.pace * ms) / TURN_MS, 0, 1);
        // Never through the page that left before it.
        leaf.p = i === 0 ? p : Math.min(p, Math.max(leaf.p, leaves[i - 1]!.p - APART));
        busy = true;
      }
      if (goes || leaf.p > CLOSING) spring(leaf, Math.max(1, leaf.lift), "lively", ms * this.pace);
      else if (this.hover(leaf, i === due && pointer?.side === side ? pointer : null, ms)) busy = true;
    });

    if (this.land(due, ms)) busy = true;
    if (this.pickNext(pointer, ms)) busy = true;
    if (this.holdOn(pointer, ms)) busy = true;
    this.tell();
    return busy;
  }

  /** One frame of a page under the pointer, or of one that closes because the pointer left. */
  private hover(leaf: Leaf, pointer: Pointer | null, ms: number) {
    if (calm()) {
      leaf.lift = pointer ? 1 : 0;
      leaf.row = pointer?.row ?? leaf.row;
      return false;
    }
    // It follows the pointer along the edge. A page that closes does not, or near a corner it would first open more.
    if (pointer) leaf.row = leaf.lift < 0.02 ? pointer.row : mix(pointer.row, leaf.row, Math.exp(-ms / 70));
    // It closes sooner when the pointer is already on the other side, or when a page has to land on it.
    const mood = pointer ? "lively" : this.pointer?.open || this.goal !== this.still ? "quick" : "soft";
    const moves = spring(leaf, pointer ? this.wanted(pointer) : 0, mood, ms);
    return moves || (pointer !== null && Math.abs(leaf.row - pointer.row) > 0.2);
  }

  /** How much the pointer lifts a page. */
  private wanted({ gap, holding }: Pointer) {
    if (holding) return 1.25 + 0.75 * smooth(this.waited / this.holdMs);
    return mix(1, 0.55, clamp((gap - HOVER.enter) / (HOVER.leave - HOVER.enter), 0, 1));
  }

  /** Puts away the pages that have arrived, on either side: the real ones take their place. True while it waits for React. */
  private land(due: number, ms: number) {
    const { leaves } = this;
    for (;;) {
      // The first page that left is the first to arrive, and the last one is the first to be back.
      const over = leaves[0]?.p === 1 && due > 0;
      const back = !over && leaves.length > Math.max(0, due) && leaves.at(-1)!.p === 0 && leaves.at(-1)!.lift === 0;
      if (!over && !back) break;
      if (leaves.length === 1 && this.now.first !== this.goal) return this.waitForReact(ms);
      const leaf = over ? leaves.shift()! : leaves.pop()!;
      leaf.picture.remove();
      if (over) {
        due -= 1;
        this.still += leaf.side * this.now.span;
      }
    }
    return false;
  }

  /** Lifts one more page off the pile when somebody asks for it. True when a page moves, or waits for its turn. */
  private pickNext(pointer: Pointer | null, ms: number) {
    const { leaves } = this;
    const last = leaves.at(-1);
    // Some pages may have landed in this same frame.
    const [side, due] = this.due();
    if (side !== 0 && due > leaves.length) {
      if (leaves.length >= MOST || (last && last.p < APART)) return true;
      return this.pick(side, pointer?.side === side ? pointer.row : null) || this.waitForReact(ms);
    }
    if (!pointer || leaves.length !== due || (last && (last.side !== pointer.side || last.p < CLEAR))) return false;
    return this.pick(pointer.side, pointer.row);
  }

  /** Copies the next page of the pile. False when React has not drawn it yet. */
  private pick(side: Side, row: number | null) {
    const from = this.still + this.leaves.length * side * this.now.span;
    const names = around(from, side, this.now.span);
    const front = this.page(names.front);
    const back = this.page(names.back);
    const place = this.measure(from, side);
    if (!this.host || !front || !back || !place || !this.page(names.under)) return false;
    const order = (this.leaves.at(-1)?.order ?? -1) + 1;
    const picture = new LeafPicture(this.host, front, back, this.rings(), order);
    // Without a pointer the page comes up from its lower corner. The lift is just above 0, or `land` takes the new page for one that is back.
    this.leaves.push({ side, from, order, picture, place, lift: 1e-6, speed: 0, row: row ?? place.top + place.height * 0.8, p: 0, way: 0, clip: null });
    return true;
  }

  /** A held card that stays on the edge turns the page. True while it is there. */
  private holdOn(pointer: Pointer | null, ms: number) {
    const last = this.leaves.at(-1);
    if (!pointer?.holding || !last || last.p > 0 || last.side !== pointer.side) return false;
    this.waited += ms;
    if (this.waited > this.holdMs) {
      const streak = this.streak + 1;
      this.ask(this.goal + pointer.side * this.now.span);
      if (this.pointer?.open) this.streak = streak;
    }
    return true;
  }

  /** How long a held card stays on the edge before the page turns. */
  private get holdMs() {
    return this.streak > 0 ? WAIT_AGAIN_MS : WAIT_MS;
  }

  /** The pages it needs are not there yet. When they do not come, the app wins. */
  private waitForReact(ms: number) {
    this.late += ms;
    if (this.late < PATIENCE_MS) return true;
    this.layDown(this.now.first);
    return false;
  }

  /** Every page is flat, at once. */
  private layDown(first: number) {
    this.leaves.forEach(({ picture }) => picture.remove());
    this.leaves = [];
    this.still = first;
    this.goal = first;
    this.late = 0;
    this.pace = 1;
    this.tell();
    this.paint();
    this.markEdge();
  }

  private tell() {
    const { still, leaves } = this;
    const reach = still + (leaves[0]?.side ?? 0) * leaves.length * this.now.span;
    if (still === this.told.still && reach === this.told.reach) return;
    this.told = { still, reach };
    this.onAir(this.told);
  }

  // ---------- the pages on screen ----------

  private page(name: number | string) {
    return this.root?.querySelector<HTMLElement>(`[data-page="${name}"]`) ?? null;
  }

  private rings() {
    return this.root?.querySelector<HTMLElement>(":scope > [data-rings]") ?? null;
  }

  private measure(first: number, side: Side): Place | null {
    const { span } = this.now;
    const area = this.root?.getBoundingClientRect();
    const page = this.page(around(first, side, span).front)?.getBoundingClientRect();
    if (!area || !page) return null;
    return {
      side,
      spine: span === 2 ? area.width / 2 : side > 0 ? 0 : area.width,
      holes: this.rings() ? RING.holes : 0,
      left: page.left - area.left,
      top: page.top - area.top,
      width: page.width,
      height: page.height,
      eye: { x: area.width / 2, y: area.height / 2 },
    };
  }

  /** Something changed on the real pages, for example a picture arrived. The copies change too. */
  private copyAgain(changed: Node[]) {
    // A page holds one list, and each of its items is copied by itself.
    const items = new Set(changed.flatMap((node) => (node instanceof Element ? node : node.parentElement)?.closest("[data-page] > * > *") ?? []));
    items.forEach((item) => {
      const name = item.closest<HTMLElement>("[data-page]")!.dataset.page;
      const index = [...item.parentElement!.children].indexOf(item);
      this.leaves.forEach(({ from, side, picture }) => {
        const { front, back } = around(from, side, this.now.span);
        if (String(front) === name) picture.refresh("front", index, item);
        if (String(back) === name) picture.refresh("back", index, item);
      });
    });
  }

  /** Draws the pages in the air, and leaves on the real pages only what is seen around them. */
  private paint() {
    const { leaves } = this;
    const { span } = this.now;
    const seen = new Map<string, string>();
    const curls = leaves.map(({ lift, row, place, p }) => turned(liftedBy(lift, row, place), p, place));
    // The holes of each page divide the rings. A piece is seen when the page at each of its ends leans away from it.
    const leans = (i: number) => (curls[i]?.rise ?? 0) > Math.PI / 2;
    const arcOf = (i: number): Arc => [curls[i + 1]?.rise ?? 0, curls[i]?.rise ?? Math.PI];
    const last = curls.findLastIndex(({ rise }) => rise > 0);
    const rings = this.rings();
    if (rings) showRest(rings, last < 0 ? null : [leans(last) ? 0 : curls[last]!.rise, leans(0) ? curls[0]!.rise : Math.PI], leaves[0]?.side ?? 1);
    leaves.forEach((leaf, i) => {
      const { side, from, picture, place, lift, p } = leaf;
      const { front, under, covered } = around(from, side, span);
      const curl = curls[i]!;
      leaf.clip ??= picture.draw(curl, place, {
        light: clamp(lift, 0, 1) * (1 - smooth(p / 0.5)),
        // A page that is only lifted keeps its shadow on the paper.
        spill: smooth(p / 0.25),
        before: curl.rise > 0 && !leans(i) && !leans(i - 1) ? arcOf(i - 1) : null,
        after: leans(i) ? arcOf(i) : null,
        // A page alone on screen goes out of sight.
        opacity: span === 1 ? 1 - smooth((p - 0.75) / 0.25) : 1,
      });
      seen.set(String(front), `z-index:${leaves.length - i};clip-path:${leaf.clip}`);
      if (i === 0) seen.set(String(covered), "z-index:0");
      // A click goes through what still covers this page.
      if (i === leaves.length - 1) seen.set(String(under), p > 0 && p < CLEAR ? "z-index:0;pointer-events:none" : "z-index:0");
    });
    this.root?.querySelectorAll<HTMLElement>("[data-page]").forEach((page) => {
      const look = seen.get(page.dataset.page!);
      // Not `visibility`, or a page that is landing could not take the focus.
      const style = look ? `visibility:visible;${look}` : leaves.length > 0 && !page.inert ? "opacity:0;pointer-events:none" : "";
      if (style === (this.styles.get(page) ?? "")) return;
      this.styles.set(page, style);
      if (style) page.style.cssText = style;
      else page.removeAttribute("style");
    });
  }
}
