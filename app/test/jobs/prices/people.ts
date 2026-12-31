// People for the tests of the programs, whose role cannot register anybody.
import type { Viewer } from "@/server/session.ts";
import { asOwner } from "../../server/cards.ts";
import { viewer } from "../../server/help.ts";

/** A new person who has nothing. */
export const newPerson = (): Promise<Viewer> =>
  asOwner(async (owner) => viewer((await owner.query<{ id: string }>("INSERT INTO portfolio.app_user (username) VALUES ($1) RETURNING user_id::text AS id", [`t${crypto.randomUUID().slice(0, 12)}`])).rows[0]!.id));
