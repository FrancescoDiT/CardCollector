/* eslint project/server-only: "off" -- a thread has no build to stop, and Node.js itself refuses that package here */
// The thread of heic.ts: a HEIC photo comes in, and its pixels go out.
import { parentPort, workerData } from "node:worker_threads";
import decode from "heic-decode";

// A file of two kilobytes can say that it is small and be huge inside, so what counts is the memory that the decoder asks for. 64 million pixels with ten bits
// for each colour take 526 MB (tried).
const MOST_BYTES = 640 * 1024 * 1024;
const { grow } = WebAssembly.Memory.prototype;
WebAssembly.Memory.prototype.grow = function (pages) {
  if (this.buffer.byteLength + pages * 65_536 > MOST_BYTES) throw new RangeError("a HEIC photo asks for too much memory");
  return grow.call(this, pages);
};

const pictures = await decode.all({ buffer: workerData.bytes });
const { data, width, height } = await pictures[workerData.main].decode();
parentPort.postMessage({ data, width, height }, [data.buffer]);
