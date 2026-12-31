// The photos of an iPhone. sharp does not open them, and the decoder takes some seconds without a pause, so it works in a thread of its own (WU-46, step 10).
import "server-only";
import { Worker } from "node:worker_threads";

export type Pixels = { data: Uint8Array<ArrayBuffer>; width: number; height: number };

const LONGEST = 30_000;

/** A file can hold more pictures, and `main` is the number of the photo. An error when it is not a whole one. */
export function openHeic(bytes: Uint8Array, main: number): Promise<Pixels> {
  // The address stays written here: with it the build finds the file of the thread and puts it in the image.
  const worker = new Worker(new URL("./heic-worker.mjs", import.meta.url), { workerData: { bytes, main } });
  let timer: NodeJS.Timeout;
  return new Promise<Pixels>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("a HEIC photo takes too long")), LONGEST);
    worker.once("message", resolve).once("error", reject).once("exit", () => reject(new Error("the thread of the HEIC photos has ended")));
  }).finally(() => {
    clearTimeout(timer);
    return worker.terminate();
  });
}
