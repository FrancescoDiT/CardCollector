/** A picture of 64 by 48 with a red half and a blue half, made for this test and packed as an iPhone does. */
export const HEIC = Buffer.from(
  "AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABw21ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAA4aWluZgAA" +
  "AAAAAgAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlmAAAAABppcmVmAAAAAAAAAA5jZHNjAAIAAQABAAAA5mlwcnAAAADFaXBjbwAAABNjb2xybmNseAACAAIABoAAAAAMY2xsaQDLAEAAAAAUaXNwZQAAAAAAAABAAAAAMAAAAAlp" +
  "cm90AAAAABBwaXhpAAAAAAMICAgAAABxaHZjQwEDcAAAALAAAAAAAB7wAPz9+PgAAAsDoAABABdAAQwB//8DcAAAAwCwAAADAAADAB5wJKEAAQAjQgEBA3AAAAMAsAAAAwAAAwAeoBQgQcGMTiHuRZVNwICBgCCiAAEACUQBwGcshEU2QAAAABlpcG1hAAAA" +
  "AAAAAAEAAQaBAgMFhoQAAAAsaWxvYwAAAABEAAACAAEAAAABAAACQwAAADQAAgAAAAEAAAH3AAAATAAAAAFtZGF0AAAAAAAAAJAAAAAGRXhpZgAATU0AKgAAAAgAAwEaAAUAAAABAAAAMgEbAAUAAAABAAAAOgEoAAMAAAABAAIAAAAAAAAAAAAZAAAAAQAA" +
  "ABkAAAABAAAAMCgBr6NF9wof/9Vw/91vC7vlKb/unsvdRp/eqtPi/D8/9iyZ1zymUfRfypL7+05ScA==", "base64");

// ---------- files made on purpose ----------

/** One tile of 1,024 by 1,024 of a single colour, packed by a Mac: how to open it, and its bytes. */
const HOW = Buffer.from("AAAAcGh2Y0MBA3AAAACwAAAAAAB48AD8/fj4AAALA6AAAQAXQAEMAf//A3AAAAMAsAAAAwAAAwB4cCShAAEAIkIBAQNwAAADALAAAAMAAAMAeKACAIAQBYh7kWVTcCAgYAiiAAEACUQBwGFSyERTZA==", "base64");
const TILE = Buffer.from(
  "AAABwigBr4IDSrqppIonnGmFlllEkkkkEEEEEEEEEEEQP51UzzarP/7qfsvnDH8vbx5AMgvXMU7Qi8AAAAMAAAMAAAMANyA47XX0Y1CiOZOj7+AAAAMAAAMAAAMABxQdMX03GLsffagAAAMAAAMAAA" +
  "MAABwwCOztkDLBgAAAAwAAAwAAAwAAETACiQb9AAADAAADAAADAAADAAKKBH9AAAADAAADAAADAAADABTwAAADAAADAAADAAADAAADACVgAAADAAADAAADAAADAAAcUAAAAwAAAwAAAwAAAwAHvAAAAwAAAwAAAwAAAwFZAAADAAADAAADAAAdcAAAAwAAAwAA" +
  "AwABYwAAAwAAAwAAAwAOCAAAAwAAAwAAAwBhwAAAAwAAAwAAAwHHAAADAAADAAAHVAAAAwAAAwAAG/AAAAMAAAMAAEnAAAADAAADAACogAAAAwAAAwABXwAAAwAAAwAC5gAAAwAAAwAEvAAAAwAAAwAIKAAAAwAAAwANGAAAAwAAAwASkAAAAwAAAwAZkAAAAw" +
  "AAAwAi4AAAAwAAAwArIAAAAwAAAwA0IAAAAwAAAwA7IAAAAwAAAwBFQAAAAwAAAwBMwA==", "base64");

const u16 = (...values: number[]) => Buffer.concat(values.map((value) => Buffer.from([value >> 8, value & 255])));
const u32 = (...values: number[]) => Buffer.concat(values.map((value) => u16(value >>> 16, value & 0xffff)));
const text = (value: string) => Buffer.from(value, "latin1");
const box = (type: string, ...parts: Buffer[]) => {
  const inside = Buffer.concat(parts);
  return Buffer.concat([u32(inside.length + 8), text(type), inside]);
};

/**
 * A HEIC file with two pictures. The first is as many tiles as asked, always the same one, and the second is the tile alone. `cut` makes a window as wide and as high
 * in the middle of the first one: then the file says only this size.
 */
export function heicOfTwo({ columns, rows, main, cut }: { columns: number; rows: number; main: "first" | "second"; cut?: number }): Buffer {
  const [width, height, window] = [columns * 1024, rows * 1024, cut ?? 1024];
  const item = (id: number, type: string, hidden = 0) => box("infe", u32(0x02000000 + hidden), u16(id, 0), text(`${type}\0`));
  const place = (id: number, inside: number, start: number, { length }: Uint8Array) => Buffer.concat([u16(id, inside, 0, 1), u32(start, length)]);
  const grid = Buffer.concat([Buffer.from([0, 0, rows - 1, columns - 1]), u16(width, height)]);
  const head = box("ftyp", text("heic\0\0\0\0mif1heic"));
  const tile = head.length + 8;
  return Buffer.concat([head, box("mdat", TILE), box("meta", u32(0),
    box("hdlr", u32(0, 0), text("pict"), Buffer.alloc(13)),
    box("pitm", u32(0), u16(main === "first" ? 2 : 3)),
    box("iinf", u32(0), u16(3), item(1, "hvc1", 1), item(2, "grid"), item(3, "hvc1")),
    box("iref", u32(0), box("dimg", u16(2, columns * rows), u16(...Array<number>(columns * rows).fill(1)))),
    box("iprp",
      box("ipco", HOW, box("ispe", u32(0, 1024, 1024)), box("ispe", u32(0, width, height)), box("clap", u32(window, 1, window, 1, 0, 1, 0, 1))),
      box("ipma", u32(0, 3), u16(1), Buffer.from([2, 0x81, 2]), u16(2), Buffer.from(cut ? [2, 3, 0x84] : [1, 3]), u16(3), Buffer.from([2, 0x81, 2]))),
    box("idat", grid),
    box("iloc", u32(0x01000000), u16(0x4400, 3), place(1, 0, tile, TILE), place(2, 1, 0, grid), place(3, 0, tile, TILE)))]);
}
