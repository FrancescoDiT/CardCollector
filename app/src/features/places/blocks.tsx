import "server-only";
import { getFormat, getT } from "@/i18n/get-t.ts";
import { pageData } from "@/server/next.ts";
import { space } from "@/server/photos/photos.ts";
import { list } from "@/server/places/places.ts";
import { PlacesList, type PlaceDoors } from "./places-list.tsx";

export async function Places(doors: Omit<PlaceDoors, "onCreate">) {
  return <PlacesList {...(await pageData((viewer) => list(viewer, {})))} {...doors} />;
}

/** How much of the disk of the server the photos of this person take. */
export async function PhotoSpace() {
  const { photos, bytes } = await pageData((viewer) => space(viewer, {}));
  const [t, { size }] = [await getT("places.space"), await getFormat()];
  return photos === 0 ? t("none") : t("some", { n: photos, size: size(bytes) });
}
