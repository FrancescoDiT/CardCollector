import "server-only";
import { cache, type ComponentProps } from "react";
import type { Scope } from "@/lib/game.ts";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { pageData } from "@/server/next.ts";
import type { Filters, Show } from "./choices.ts";
import { CustomSetCards } from "./custom-set-cards.tsx";
import { CustomSetHead, type CustomDoors } from "./custom-set-head.tsx";
import { CustomSetsPanel } from "./custom-sets-panel.tsx";

/** The custom sets in the page of the sets. */
export async function CustomSets({ game, filters: { search, ownedOnly }, setDoors }: { game: Scope; filters: Filters } & Pick<ComponentProps<typeof CustomSetsPanel>, "setDoors">) {
  const input = { game, search, ownedOnly };
  return <CustomSetsPanel drawn={{ input, data: await pageData((viewer) => customSets.list(viewer, input)) }} setDoors={setDoors} />;
}

/** Both blocks of the page need it, and it is read once for each request. */
const oneOf = cache((customSetId: string) => pageData((viewer) => customSets.one(viewer, { customSetId })));

export const CustomHead = async ({ customSetId, doors }: { customSetId: string; doors: CustomDoors }) => <CustomSetHead set={await oneOf(customSetId)} doors={doors} />;

export async function CustomCards({ customSetId, show, ...doors }: { customSetId: string; show: Show } & Pick<ComponentProps<typeof CustomSetCards>, "wishDoors" | "onWishMissing">) {
  const input = { customSetId, show, page: 1 };
  const [set, data] = await Promise.all([oneOf(customSetId), pageData((viewer) => customSets.checklist(viewer, input))]);
  return <CustomSetCards set={set} drawn={{ input, data }} {...doors} />;
}
