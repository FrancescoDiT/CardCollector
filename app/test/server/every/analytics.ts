import * as analytics from "@/server/analytics/analytics.ts";
import { samples } from "../every.ts";

/** The last month, one game, days chosen by hand with the last one before today, and days outside the history. */
const inputs = () => [
  { period: { days: 30 as const } }, { game: "yugioh" as const, period: { days: 7 as const } }, { period: { from: "2020-01-01", to: "2099-12-31" } }, { game: "magic" as const, period: { from: "2020-01-01", to: "2020-02-01" } },
];

export default samples(analytics, {
  headline: { inputs }, value: { inputs }, added: { inputs }, kinds: { inputs }, movers: { inputs }, spent: { inputs }, mix: { inputs }, top: { inputs },
});
