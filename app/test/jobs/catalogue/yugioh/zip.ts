import { crc32, deflateRawSync } from "node:zlib";

/** A ZIP file with these files, every other one not compressed. */
export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [i, [name, text]] of Object.entries(files).entries()) {
    const content = Buffer.from(text);
    const method = i % 2 ? 8 : 0;
    const packed = method ? deflateRawSync(content) : content;
    const both = Buffer.alloc(26); // from the version to the length of the extra part, the same in the two headers
    both.writeUInt16LE(20, 0);
    both.writeUInt16LE(method, 4);
    both.writeUInt32LE(crc32(content), 10);
    both.writeUInt32LE(packed.length, 14);
    both.writeUInt32LE(content.length, 18);
    both.writeUInt16LE(Buffer.byteLength(name), 22);
    const extra = Buffer.from([1, 2, 1, 0, 9]); // only in front of the content, as some programs do
    const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), both, Buffer.from(name), extra]);
    local.writeUInt16LE(extra.length, 28);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), both, place, Buffer.from(name)]));
    parts.push(local, packed);
    at += local.length + packed.length;
  }
  const all = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(index.length, 8);
  end.writeUInt16LE(index.length, 10);
  end.writeUInt32LE(all.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, all, end]);
}
