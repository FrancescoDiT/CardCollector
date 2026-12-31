import type { z } from "zod";
import type { SetBrief } from "../../../src/contracts/cards-in-common.ts";
import type * as notices from "../../../src/contracts/notices.ts";
import type { Examples } from "./example.ts";
import { dragon, firstEdition } from "./things.ts";

const phoenix: z.input<typeof SetBrief> = {
  setId: "1961", game: "yugioh", code: "IMPH", name: { text: "Immortal Phoenix", lang: "en" }, releasedOn: "2027-01-28", symbol: false,
};
const calendar = { games: "yugioh,magic", lang: "it" } as const;

export const examples: Examples<typeof notices> = {
  list: {
    input: { game: null },
    output: {
      unread: 3,
      registered: [{ key: { kind: "registered", userId: "3" }, unread: true, name: "luca", registeredAt: "2026-12-25T09:12:40.118Z" }],
      alerts: [
        {
          key: { kind: "alert", alertId: "57", day: "2026-12-24" },
          unread: true,
          printing: dragon,
          variantId: "71402",
          version: firstEdition,
          price: { amount: "289.00", currency: "EUR" },
          limit: { amount: "300.00", currency: "EUR" },
          direction: "below",
        },
      ],
      wishes: [
        {
          key: { kind: "wish", printingId: "40211", day: "2026-12-22" },
          unread: true,
          printing: dragon,
          variantId: "71403",
          version: null,
          price: { amount: "24.90", currency: "EUR" },
          limit: { amount: "25.00", currency: "EUR" },
          wishes: 2,
        },
      ],
      released: [],
      coming: [],
      announced: [{ key: { kind: "announced", setId: "1961" }, unread: false, set: phoenix }],
      followed: [],
      next: phoenix,
    },
  },
  unread: { input: { game: "yugioh" }, output: { unread: 2 } },
  markRead: {
    input: { keys: [{ kind: "wish", printingId: "40211", day: "2026-12-22" }, { kind: "released", setId: "1204" }] },
    output: {},
  },
  calendar: {
    input: {},
    output: {
      code: "0f8d1c5e-6b0a-4f52-9d5e-3c1b7a9e2f64",
      games: [
        { game: "yugioh", sets: 19, coming: 4 },
        { game: "pokemon", sets: 8, coming: 0 },
        { game: "magic", sets: 14, coming: 6 },
      ],
    },
  },
  createCalendar: { input: {}, output: { code: "0f8d1c5e-6b0a-4f52-9d5e-3c1b7a9e2f64" } },
  replaceCalendar: { input: {}, output: { code: "a3b61f0c-94d7-4e0b-8a56-51c2f07d9be3" } },
  removeCalendar: { input: {}, output: {} },
  downloadCalendar: { input: calendar, output: null },
  calendarFeed: { input: { code: "0f8d1c5e-6b0a-4f52-9d5e-3c1b7a9e2f64", ...calendar }, output: null },
};
