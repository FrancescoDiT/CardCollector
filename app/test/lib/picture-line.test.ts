// The line of the pictures of a page, with a browser that only remembers what it was asked.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Asker } from "@/lib/picture-line.ts";

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src?: string;
  removeAttribute() {
    delete this.src;
  }
  constructor() {
    images.push(this);
  }
}
let images: FakeImage[] = [];
let line: typeof import("@/lib/picture-line.ts");
/** The addresses that the browser is asking for now. */
const open = () => images.flatMap(({ src, onload }) => (src && onload ? [src] : []));
const end = (address: string, how: "onload" | "onerror" = "onload") => {
  const image = images.find(({ src, onload }) => src === address && onload)!;
  const tell = image[how]!;
  image.onload = image.onerror = null;
  tell();
};
const asker = () => ({ near: false, fail: vi.fn<Asker["fail"]>() });
const want = (...addresses: string[]) => addresses.map((address) => {
  const one = asker();
  line.want(address, one);
  return one;
});

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Image", FakeImage);
  images = [];
  vi.resetModules(); // the line is one for a page
  line = await import("@/lib/picture-line.ts");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("three at a time, in order, and one request for who shows the same picture", () => {
  const seen = vi.fn();
  line.onArrival(seen);
  want("a", "a", "b", "c", "d", "e");
  expect(open()).toEqual(["a", "b", "c"]);
  end("b");
  expect(open()).toEqual(["a", "c", "d"]);
  expect([line.versionOf("b"), line.versionOf("a"), seen.mock.calls.length]).toEqual([1, 0, 1]);
  end("a");
  end("c");
  end("d");
  end("e");
  expect(images).toHaveLength(5);
});

test("everybody who shows a picture that does not exist is told, and the line goes on", () => {
  const [first, second, other] = want("a", "a", "b", "c", "d");
  end("a", "onerror");
  expect([first!.fail, second!.fail, other!.fail].map(({ mock }) => mock.calls.length)).toEqual([1, 1, 0]);
  expect([line.versionOf("a"), open()]).toEqual([0, ["b", "c", "d"]]);
  want("a"); // the next time it is asked again
  end("b");
  expect(open()).toEqual(["c", "d", "a"]);
});

test("a picture that goes far before its turn leaves the line, and one already asked keeps its place", () => {
  const [a, , , d] = want("a", "b", "c", "d", "e");
  line.passBy("d", d!);
  line.passBy("a", a!);
  expect(open()).toEqual(["a", "b", "c"]);
  end("b");
  expect(open()).toEqual(["a", "c", "e"]);
  line.want("d", d!); // it comes back
  end("c");
  expect(open()).toEqual(["a", "e", "d"]);
});

test("after a second without an answer a picture gives its place to the next one and goes to the end", () => {
  const [a] = want("a", "b", "c");
  vi.advanceTimersByTime(5000);
  expect(open()).toEqual(["a", "b", "c"]); // nobody waits for the place
  line.passBy("a", a!);
  want("d");
  expect(open()).toEqual(["b", "c", "d"]);
  want("e");
  expect(open()).toEqual(["c", "d", "e"]);
  end("d");
  expect(open()).toEqual(["c", "e", "b"]); // "a" is far from the screen, so it is not in the line any more
  expect(images[0]!.src).toBeUndefined(); // the browser does not go on with it
  line.want("a", a!); // "c" is late too
  expect(open()).toEqual(["e", "b", "a"]);
  end("e");
  expect(open()).toEqual(["b", "a", "c"]);
});

test("a picture that nobody shows any more frees its connection at once", () => {
  const [a, twin] = want("a", "a", "b", "c", "d");
  line.leave("a", a!);
  expect(open()).toEqual(["a", "b", "c"]);
  line.leave("a", twin!);
  expect(open()).toEqual(["b", "c", "d"]);
  expect(images[0]).toMatchObject({ onload: null, onerror: null });
  expect(images[0]!.src).toBeUndefined();
  line.leave("nowhere", a!);
});

test("a picture that was read again is another version, and one that did not arrive is not", async () => {
  want("a");
  end("a");
  const fetched = vi.fn(async (address: string) => (address === "gone" ? Promise.reject(new Error("offline")) : new Response("x", { status: address === "no" ? 404 : 200 })));
  vi.stubGlobal("fetch", fetched);
  await line.readPicturesAgain(["a", "b", "no", "gone"]);
  expect(["a", "b", "no", "gone"].map(line.versionOf)).toEqual([2, 1, 0, 0]);
  expect(fetched).toHaveBeenCalledWith("a", { cache: "reload" });
});
