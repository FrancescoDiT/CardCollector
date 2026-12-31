// How the large picture shines: almost nothing on a plain card, strong on a foil and on the rare ones.
import type { HoloCardProps } from "@/components/bits/HoloCard";
import type { OutputOf } from "@/contracts/core.ts";
import type { head } from "@/contracts/card-page.ts";

type Head = OutputOf<typeof head>;
type Foil = Pick<HoloCardProps, "preset" | "intensity" | "edgeSparkle" | "frame" | "glare" | "idle">;

/** Rarities with a foil of their own. The first match wins. */
const PRESETS: readonly [RegExp, NonNullable<HoloCardProps["preset"]>][] = [
  [/hyper|gold/i, "gold"],
  [/starlight/i, "stars"],
  [/collector/i, "swirl"],
  [/ultimate/i, "shards"],
  [/special illustration/i, "swirl"],
];
const PLAIN: Foil = { preset: "rainbow", intensity: 0.04, edgeSparkle: 0, frame: 0, glare: 0.06, idle: false };

/** A foil of Yu-Gi-Oh! is told by the rarity, the other games have a foil version. */
export const isShiny = ({ game, rarity }: Head["printing"], { finish }: Head["versions"][number]) => finish !== "normal" || (game === "yugioh" && (rarity?.tier ?? 1) >= 3);

export function foilOf(printing: Head["printing"], version: Head["versions"][number]): Foil {
  if (!isShiny(printing, version)) return PLAIN;
  const { game, rarity } = printing;
  const tier = rarity?.tier ?? 1;
  const frame = game === "magic" ? 0 : 3.5; // the pictures of Magic often go to the edge
  const own = PRESETS.find(([words]) => words.test(rarity?.name ?? ""))?.[1];
  if (own || tier >= 4) return { preset: own ?? "rainbow", intensity: tier >= 5 ? 0.7 : 0.55, edgeSparkle: game === "yugioh" ? 0.3 : 0.6, frame, glare: 0.3, idle: true };
  if (version.finish === "reverse") return { preset: "glitter", intensity: 0.4, edgeSparkle: 0.2, frame, glare: 0.2, idle: false };
  return { preset: "cosmos", intensity: 0.4, edgeSparkle: 0.3, frame, glare: 0.2, idle: false };
}
