// The sizes that the screens ask for, made from the file of a source. No file of a source reaches the browser as it is: a drawing (SVG) can carry a program,
// and a page of HTML or half a picture can arrive under any name.
import "server-only";
import sharp from "sharp";
import { IMAGE_WIDTHS, SET_PICTURE_BOX } from "@/contracts/images.ts";

/** What a picture is of: a card, or the symbol or the logo of an expansion. */
export type Kind = "card" | keyof typeof SET_PICTURE_BOX;
/** A card has three sizes. A symbol and a logo have one, with their own name. */
export type Size = keyof typeof IMAGE_WIDTHS | keyof typeof SET_PICTURE_BOX;

const FORMATS: Readonly<Record<Kind, readonly string[]>> = { card: ["jpeg", "png", "webp"], symbol: ["jpeg", "png", "webp", "svg"], logo: ["jpeg", "png", "webp", "svg"] };
const MOST_PIXELS = 64_000_000;
/** The points in an inch of a drawing in its own size. */
const USUAL_DENSITY = 72;

const widths = Object.entries(IMAGE_WIDTHS) as [Size, number][];
const boxesOf = (kind: Kind): (readonly [Size, { width: number; height?: number }])[] =>
  kind === "card" ? widths.map(([size, width]) => [size, { width }] as const) : [[kind, SET_PICTURE_BOX[kind]]];

/** All the sizes of a picture, or an error when the bytes are not a whole picture. The same bytes always give the same files. */
export async function sizesOf(bytes: Buffer, kind: Kind): Promise<Map<Size, Buffer>> {
  const { format, width, height } = await sharp(bytes).metadata();
  if (!FORMATS[kind].includes(format)) throw new Error(`a picture cannot be ${format}`);
  if (width * height > MOST_PIXELS) throw new Error(`${width} by ${height} pixels are too many`);
  const made = boxesOf(kind).map(async ([size, box]) => {
    // A drawing has no size of its own, so it is drawn as large as its box.
    const grows = Math.min(box.width / width, (box.height ?? Infinity) / height);
    const picture = sharp(bytes, { failOn: "truncated", limitInputPixels: MOST_PIXELS, ...(format === "svg" && { density: Math.max(1, USUAL_DENSITY * grows) }) });
    return [size, await picture.resize({ ...box, fit: "inside", withoutEnlargement: true }).webp({ quality: 80, effort: 2 }).toBuffer()] as const;
  });
  return new Map(await Promise.all(made));
}
