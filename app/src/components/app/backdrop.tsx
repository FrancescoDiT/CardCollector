"use client";
import dynamic from "next/dynamic";
import type { Settings } from "@/contracts/settings.ts";
import type { Scope } from "@/lib/game.ts";
import { useIsDark } from "@/lib/use-is-dark.ts";
import { Fails } from "./later.tsx";
import { PALETTES } from "./palettes.ts";

// The code of an effect arrives only when it is chosen. Each one stops by itself when the tab is hidden, and stands still with "reduce motion".
const Aurora = dynamic(() => import("@/components/bits/Aurora"), { ssr: false });
const DotGrid = dynamic(() => import("@/components/bits/DotGrid"), { ssr: false });
const Silk = dynamic(() => import("@/components/bits/Silk"), { ssr: false });
const Galaxy = dynamic(() => import("@/components/bits/Galaxy"), { ssr: false });
const Topography = dynamic(() => import("@/components/bits/Topography"), { ssr: false });

const GAME_COLORS = {
  yugioh: ["#9887ef", "#6a4ce2", "#c08be0"],
  pokemon: ["#ca900a", "#e8c04a", "#d9762f"],
  magic: ["#de4a3c", "#e98a4b", "#a33a5e"],
};

/** The effects draw on a canvas and understand only this way of writing a colour. */
function hexOf(lightness: number, chroma: number, hue: number) {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const x = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
  return `#${channels
    .map((light) => Math.min(1, Math.max(0, light)))
    .map((light) => (light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055))
    .map((light) => Math.round(light * 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** The effect behind a page, in the colours of the chosen game, or of the accent. On the login and the registration the look comes from the cookie (`settingsNow`). */
export function Backdrop({ look: { backdrop: effect, palette, accentHue }, game = null }: { look: Pick<Settings, "backdrop" | "palette" | "accentHue">; game?: Scope }) {
  const dark = useIsDark();
  if (effect === "none") return null;
  const hue = accentHue ?? PALETTES[palette].ah;
  const colors = game ? GAME_COLORS[game] : [hexOf(0.7, 0.115, hue), hexOf(0.62, 0.13, hue + 45), hexOf(0.56, 0.14, hue + 85)];
  return (
    <div
      aria-hidden
      data-backdrop-effect={effect}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ maskImage: "linear-gradient(to bottom, black 20%, rgb(0 0 0 / .5) 80%)" }}
    >
      {/* After an update of the app the file of an effect can be gone. The page does not need it. */}
      <Fails of={effect} failed={() => null}>
        {effect === "aurora" && <Aurora colorStops={colors} lightMode={!dark} amplitude={0.9} opacity={dark ? 0.34 : 0.45} speed={0.5} />}
        {effect === "dots" && <DotGrid baseColor={dark ? "#33474d" : "#c3d0d3"} activeColor={colors[0]} dotSize={3} gap={22} opacity={0.8} />}
        {effect === "silk" && <Silk color={colors[0]} lightMode={!dark} speed={2} style={{ opacity: 0.24 }} />}
        {effect === "galaxy" && <Galaxy starColors={colors} lightMode={!dark} transparent density={0.8} speed={0.4} opacity={0.7} style={{ position: "absolute", inset: 0 }} />}
        {effect === "topography" && <Topography color={colors[0]} lightMode={!dark} opacity={0.45} speed={0.3} />}
      </Fails>
    </div>
  );
}
