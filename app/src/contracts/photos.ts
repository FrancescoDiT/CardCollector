// Photos of the owned copies. Server: WU-46. Screens: WU-27.
// A photo belongs to a kind of copy: a version in one language and condition. Only its owner can see it.

import { z } from "zod";
import { fileRoute, reading, writing } from "./core.ts";
import { fileTooLarge, notFound, nothing } from "./errors.ts";
import { Count, HoldingId, Moment, PhotoId } from "./values.ts";

/** Photos of one kind of copy. */
export const MAX_PHOTOS = 6;

export const Photo = z.strictObject({ photoId: PhotoId, addedAt: Moment });

/** The sides are never longer than this, in pixels. A smaller photo is not made larger. */
export const PHOTO_SIDES = { small: 320, large: 2000 } as const;
export const PhotoSize = z.enum(["small", "large"]);

/** The content is not a picture that the server can open, whatever the name says. Also the answer for more than 64 million pixels. */
export const notAPicture = nothing;
/** This kind of copy already has all the photos it can have. */
export const tooManyPhotos = z.strictObject({ limit: z.int().min(1) });

/**
 * Adds a photo to a kind of copy. The body is the file as it is, one for each request.
 * The server turns it upright, takes away the position and every other hidden data, and keeps two sizes.
 */
export const add = fileRoute({
  name: "photos.add",
  method: "POST",
  path: "/api/photos",
  sends: { types: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"], maxBytes: 10 * 1024 * 1024 },
  input: z.strictObject({
    holdingId: HoldingId,
    /** Made by the browser, one for each chosen file. A photo sent again after a lost connection is then saved once. */
    uploadId: z.uuid(),
  }),
  output: z.strictObject({ photo: Photo }),
  errors: { notFound, fileTooLarge, notAPicture, tooManyPhotos },
});

/** A photo in one of its two sizes, always as JPEG. */
export const picture = fileRoute({
  name: "photos.picture",
  method: "GET",
  path: "/api/photos/{photoId}/{size}",
  returns: ["image/jpeg"],
  input: z.strictObject({ photoId: PhotoId, size: PhotoSize }),
  errors: { notFound },
});

/** Removes a photo. The undo puts it back where it was. */
export const remove = writing({
  name: "photos.remove",
  undo: true,
  input: z.strictObject({ photoId: PhotoId }),
  output: z.strictObject({}),
  errors: { notFound },
});

/** The photos of the person and the space that they take, for the settings. */
export const space = reading({
  name: "photos.space",
  input: z.strictObject({}),
  output: z.strictObject({ photos: Count, bytes: Count }),
});
