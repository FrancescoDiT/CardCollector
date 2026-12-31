// Only compiled, never run: an id from the browser cannot become the owner of the rows of a query.
import type { Viewer } from "@/server/session.ts";
import { deletedAccount, self, type Subject } from "@/server/subject.ts";

declare const viewer: Viewer;
declare const input: { userId: string };
declare function ownedCards(subject: Subject): void;

ownedCards(self(viewer));
// @ts-expect-error: an id
ownedCards(input.userId);
// @ts-expect-error: who looks is not whose rows
ownedCards(viewer);
// @ts-expect-error: an object with the same fields
ownedCards({ userId: input.userId, priceSourceId: null });
// @ts-expect-error: a copy with another id
ownedCards({ ...self(viewer), userId: input.userId });
// @ts-expect-error: null when it is not a deleted account, or when who asks is not the administrator
ownedCards(await deletedAccount(viewer, input.userId));
