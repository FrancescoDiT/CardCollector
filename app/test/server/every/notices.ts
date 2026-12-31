import { db, sql } from "@/server/db.ts";
import * as notices from "@/server/notices/notices.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";
import { newPerson } from "../help.ts";

/** The notices that test/database/people.ts writes, and an account for the administrator. */
const keys = async ({ AlertId: [, reached] }: { AlertId: string[] }) => {
  const { rows: [when] } = await sql<{ yesterday: string }>`SELECT current_date - 1 AS yesterday`.execute(db);
  const day = when!.yesterday;
  return [
    { kind: "alert", alertId: reached!, day }, { kind: "wish", printingId: (await version("fin 116", "etched")).printingId, day }, { kind: "released", setId: (await version("CHIM-EN050")).setId },
    { kind: "announced", setId: (await version("hob 247", "normal")).setId }, { kind: "registered", userId: (await newPerson()).userId }] as const;
};
const content = { games: "yugioh,pokemon,magic", lang: "it" } as const;

export default samples(notices, {
  list: { inputs: () => [{}, { game: "magic" }] },
  unread: { inputs: () => [{}, { game: "yugioh" }] },
  markRead: { inputs: async (mine) => (await keys(mine)).map((key) => ({ keys: [key] })), foreign: { "keys[].alertId": "ignored" } },
  calendar: { inputs: () => [{}] },
  createCalendar: { inputs: () => [{}] },
  replaceCalendar: { inputs: () => [{}] },
  removeCalendar: { inputs: () => [{}] },
  downloadCalendar: { inputs: () => [content, { games: "magic", lang: "en" }] },
  calendarFeed: {
    inputs: async ({ who }) => {
      const { rows: [person] } = await sql<{ code: string }>`SELECT coalesce(calendar_token, gen_random_uuid()) AS code FROM portfolio.app_user WHERE user_id = ${who.userId}`.execute(db);
      return [{ code: person!.code, ...content }];
    },
  },
});
