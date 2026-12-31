import * as places from "@/server/places/places.ts";
import { samples } from "../every.ts";

export default samples(places, {
  list: { inputs: () => [{}] },
  create: { inputs: () => [{ name: "New", kind: "box" }] },
  update: { inputs: ({ PlaceId: [box] }) => [{ placeId: box, name: "Another name", kind: "binder" }] },
  putAway: { inputs: ({ PlaceId: [, binder], HoldingId: [first, second] }) => [{ holdingIds: [first, second!], placeId: binder!, note: "page 1" }] },
  remove: { inputs: ({ PlaceId: [box] }) => [{ placeId: box }] },
});
