import "server-only";
import type { add } from "@/contracts/copies.ts";
import type { Action } from "@/lib/calls.ts";
import { wishForm } from "@/server/copies/copies.ts";
import { sources } from "@/server/health/health.ts";
import { pageData } from "@/server/next.ts";
import { WishCopy } from "./add-wish-screen.tsx";
import { CountsText } from "./day-panel.tsx";

/** From which day the copies with an old date count in the value chart. */
export async function CountsFrom() {
  const { pricesSince } = await pageData((viewer) => sources(viewer, {}));
  return <CountsText pricesSince={pricesSince} />;
}

/** A wish that is not there any more is a page that does not exist, `not-found.tsx` of the page. */
export async function WishForm({ wishId, onAdd }: { wishId: string; onAdd: Action<typeof add> }) {
  const { start, limit, ...data } = await pageData((viewer) => wishForm(viewer, { wishId }));
  return <WishCopy key={wishId} data={data} wish={{ wishId, start, limit }} onAdd={onAdd} />;
}
