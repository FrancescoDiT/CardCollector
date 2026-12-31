// Pictures of the cards. Server: WU-25. Screens: every screen with a card.
// They come from the sources once, then from our server. The ones of the owned cards arrive in the background, right after the cards are added or imported.
// An address names one picture, so the server never chooses another language by itself:
// the readings say which languages exist (`Picture` in cards-in-common.ts).

import { z } from "zod";
import { fileRoute } from "./core.ts";
import { notFound, nothing } from "./errors.ts";
import { CardLanguage, PrintingId, SetId } from "./values.ts";

/**
 * Width in pixels. A picture is never made larger than the original.
 * Small is for the rows of a list, medium for a card in a grid or in a pocket, large for the page of the card.
 */
export const IMAGE_WIDTHS = { small: 128, medium: 400, large: 800 } as const;
export const ImageSize = z.enum(["small", "medium", "large"]);

/** The picture is not here yet and its source does not answer now. The screen draws the front, and the next request tries again. */
export const sourceNotAnswering = nothing;

/**
 * The picture of a card in one language. When it does not exist the answer is `notFound`, and the screen draws the front.
 * The browser keeps it for a week.
 */
export const card = fileRoute({
  name: "images.card",
  method: "GET",
  path: "/api/images/{printingId}/{lang}/{size}",
  returns: ["image/webp"],
  input: z.strictObject({ printingId: PrintingId, lang: CardLanguage, size: ImageSize }),
  errors: { notFound, sourceNotAnswering },
});

/** The box in pixels where a picture of an expansion fits. It is made larger only when it is a drawing without a size of its own (SVG). */
export const SET_PICTURE_BOX = { symbol: { width: 192, height: 192 }, logo: { width: 480, height: 192 } } as const;

/**
 * The symbol or the logo of an expansion, on a transparent background when the source has it so. Many expansions have only one of the two, or none.
 * The symbols of Magic have one colour: the screen uses them as a mask, in the colour of the text.
 */
export const set = fileRoute({
  name: "images.set",
  method: "GET",
  path: "/api/images/sets/{setId}/{kind}",
  returns: ["image/webp"],
  input: z.strictObject({ setId: SetId, kind: z.enum(["symbol", "logo"]) }),
  errors: { notFound, sourceNotAnswering },
});

/**
 * The pictures of the binder page on the login and on the registration, the only ones that need no session.
 * The server has the list of the nine cards, so nobody can ask for another one. When a picture is not there the screen draws the front.
 */
export const door = fileRoute({
  name: "images.door",
  who: "guest",
  method: "GET",
  path: "/api/images/door/{place}",
  returns: ["image/webp"],
  input: z.strictObject({ place: z.string().regex(/^[1-9]$/) }),
  errors: { notFound, sourceNotAnswering },
});

/**
 * Asks the source again for the picture of a card, when it was wrong or has changed. If the source does not answer, the old one stays.
 * It is a route and not a writing, because it waits for another site and changes nothing that belongs to the person.
 */
export const readAgain = fileRoute({
  name: "images.readAgain",
  method: "POST",
  path: "/api/images/{printingId}/{lang}",
  input: z.strictObject({ printingId: PrintingId, lang: CardLanguage }),
  /** False when the source has the same picture and the files here were right. With true the browser asks for its sizes again, without using the ones it kept. */
  output: z.strictObject({ changed: z.boolean() }),
  errors: { notFound, sourceNotAnswering },
});
