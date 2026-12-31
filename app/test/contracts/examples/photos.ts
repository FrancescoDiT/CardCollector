import type * as photos from "../../../src/contracts/photos.ts";
import type { Examples } from "./example.ts";

export const examples: Examples<typeof photos> = {
  add: {
    input: { holdingId: "5120", uploadId: "2b0f4f0e-6f0e-4f43-8a5d-7a2f3d9b1c55" },
    output: { photo: { photoId: "77", addedAt: "2026-12-20T17:41:09.120Z" } },
    refusals: { fileTooLarge: { maxBytes: 10485760 }, tooManyPhotos: { limit: 6 } },
  },
  picture: { input: { photoId: "77", size: "small" }, output: null },
  remove: { input: { photoId: "77" }, output: {} },
  space: { input: {}, output: { photos: 34, bytes: 11240448 } },
};
