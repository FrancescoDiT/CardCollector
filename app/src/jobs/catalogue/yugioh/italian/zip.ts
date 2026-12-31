import { crc32, inflateRawSync } from "node:zlib";

/**
 * The files of a ZIP whose name fits, one at a time. Node.js has no reader of its own for this format, and this one is for the archive of YGOJSON:
 * no password, not more than 65,534 files nor 4 GB.
 */
export function* unzip(zip: Buffer, wanted: (name: string) => boolean): Generator<[name: string, content: Buffer]> {
  const end = zip.lastIndexOf("PK\x05\x06", undefined, "latin1");
  if (end < 0) throw new Error("not a whole ZIP file");
  const files = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < files; i++) {
    const [method, sum, size, start] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 16), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 42)];
    const [nameLength, extraLength, commentLength] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;
    if (!wanted(name)) continue;
    const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
    const packed = zip.subarray(from, from + size);
    const content = method === 0 ? packed : inflateRawSync(packed);
    if (crc32(content) !== sum) throw new Error(`${name} is broken in the ZIP file`);
    yield [name, content];
  }
}
