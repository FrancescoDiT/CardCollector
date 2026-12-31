import type * as settings from "../../../src/contracts/settings.ts";
import { startingSettings } from "../../../src/contracts/settings.ts";
import type { Examples } from "./example.ts";

export const examples: Examples<typeof settings> = {
  frame: {
    input: {},
    output: {
      userName: "mario.rossi",
      administrator: true,
      settings: { ...startingSettings, palette: "felt", accentHue: null, currency: "USD", "notice.magic.announced": false },
      today: "2026-12-24",
      rateOn: "2026-12-23",
      pricesDay: "2026-12-24",
    },
  },
  change: { input: { palette: "felt", accentHue: null }, output: {} },
  reset: { input: {}, output: {} },
};
