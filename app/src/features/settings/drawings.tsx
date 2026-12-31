"use client";
// Small drawings of what each value does. They have the colours of the page around them, so they follow the palette and the light or dark mode.
import type { CSSProperties, ReactNode } from "react";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { PALETTES } from "@/components/app/palettes.ts";
import type { Settings } from "@/contracts/settings.ts";
import { useGame } from "@/lib/game.ts";

export function PaletteDrawing({ value }: { value: Settings["palette"] }) {
  const { nh, nc, ah, ac } = PALETTES[value];
  const card = "h-9 w-6 rounded-[3px] bg-[oklch(0.998_calc(var(--nc)*0.08)_var(--nh))] dark:bg-[oklch(0.32_calc(var(--nc)*1.2)_var(--nh))]";
  return (
    <span
      style={{ "--nh": nh, "--nc": nc, "--ah": ah, "--ac": ac } as CSSProperties}
      className="flex size-full items-center justify-center gap-1 bg-[oklch(0.945_calc(var(--nc)*0.8)_var(--nh))] dark:bg-[oklch(0.198_var(--nc)_var(--nh))]"
    >
      <i className={card} />
      <i className="h-9 w-6 rounded-[3px] bg-[oklch(0.47_var(--ac)_var(--ah))] dark:bg-[oklch(0.83_var(--ac)_var(--ah))]" />
      <i className={card} />
    </span>
  );
}

const FONTS: Readonly<Record<Settings["font"], { family: string; stretch: string }>> = {
  archivo: { family: "var(--font-archivo)", stretch: "112%" },
  geist: { family: "var(--font-geist-sans)", stretch: "100%" },
  bricolage: { family: "var(--font-bricolage)", stretch: "100%" },
};
export function FontDrawing({ value }: { value: Settings["font"] }) {
  const { family, stretch } = FONTS[value];
  return (
    <span style={{ fontFamily: family }} className="flex size-full flex-col items-center justify-center gap-1 leading-none">
      <span className="text-2xl font-semibold tracking-tight" style={{ fontStretch: stretch }}>Aa</span>
      <span className="text-xs text-muted-foreground tabular-nums">151/207</span>
    </span>
  );
}

const RADIUS: Readonly<Record<Settings["radius"], string>> = { square: "0.125rem", soft: "0.625rem", round: "1.1rem" };
export function RadiusDrawing({ value }: { value: Settings["radius"] }) {
  return (
    <span className="flex size-full items-end justify-end">
      <span className="h-12 w-[78%] border-t-2 border-l-2 border-primary bg-card" style={{ borderTopLeftRadius: `calc(${RADIUS[value]} * 1.4)` }} />
    </span>
  );
}

const LINES: Readonly<Record<Settings["density"], { lines: number; gap: number }>> = { comfortable: { lines: 3, gap: 9 }, compact: { lines: 5, gap: 3 } };
export function DensityDrawing({ value }: { value: Settings["density"] }) {
  const { lines, gap } = LINES[value];
  return (
    <span className="flex size-full flex-col justify-center px-4" style={{ gap }}>
      {Array.from({ length: lines }, (_, i) => <i key={i} className="h-2 shrink-0 rounded-[2px] bg-foreground/25 first:bg-primary" />)}
    </span>
  );
}

// ---------- a page seen from far away ----------

/** The part that the setting moves, and the rest of the page. */
const PART = "fill-primary";
const REST = "fill-foreground/15";

function Screen({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 96 64" className="size-full">
      <rect x="6.5" y="5.5" width="83" height="53" rx="3" className="fill-card stroke-foreground/25" />
      {children}
    </svg>
  );
}

const boxes = (all: readonly (readonly [x: number, y: number, width: number, height: number])[], className: string) =>
  all.map(([x, y, width, height]) => <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="2" className={className} />);

const NAVIGATION: Readonly<Record<Settings["nav"], ReactNode>> = {
  sidebar: <>{boxes([[10, 9, 14, 46]], PART)}{boxes([[28, 9, 58, 22], [28, 34, 27, 21], [59, 34, 27, 21]], REST)}</>,
  top: <>{boxes([[10, 9, 76, 7]], PART)}{boxes([[10, 20, 76, 17], [10, 40, 36, 15], [50, 40, 36, 15]], REST)}</>,
  dock: <>{boxes([[26, 47, 44, 8]], PART)}{boxes([[10, 9, 76, 17], [10, 29, 36, 15], [50, 29, 36, 15]], REST)}</>,
};
export const NavDrawing = ({ value }: { value: Settings["nav"] }) => <Screen>{NAVIGATION[value]}</Screen>;

/** Nine cards. */
const pockets = (left: number, step: number, width: number) =>
  Array.from({ length: 9 }, (_, i) => <rect key={`${left} ${i}`} x={left + (i % 3) * step} y={9 + Math.floor(i / 3) * 16} width={width} height="14" rx="1" className={PART} />);

const HOME: Readonly<Record<Settings["home"], ReactNode>> = {
  value: (
    <>
      <rect x="10" y="9" width="22" height="5" rx="1.5" className={PART} />
      <path d="M10 36 24 30 36 33 50 24 64 27 86 15" fill="none" className="stroke-primary" strokeWidth="2" strokeLinejoin="round" />
      {boxes([[10, 42, 23, 13], [36.5, 42, 23, 13], [63, 42, 23, 13]], REST)}
    </>
  ),
  binder: <>{pockets(10, 10, 8)}{boxes([[43, 9, 43, 28], [43, 40, 43, 15]], REST)}</>,
  releases: <>{boxes([[10, 9, 17.5, 13], [29.5, 9, 17.5, 13], [49, 9, 17.5, 13], [68.5, 9, 17.5, 13]], PART)}{boxes([[10, 26, 76, 16], [10, 45, 76, 10]], REST)}</>,
};
export const HomeDrawing = ({ value }: { value: Settings["home"] }) => <Screen>{HOME[value]}</Screen>;

const CARD_VIEW: Readonly<Record<Settings["cardView"], ReactNode>> = {
  grid: Array.from({ length: 10 }, (_, i) => <rect key={i} x={11 + (i % 5) * 15.2} y={9 + Math.floor(i / 5) * 24} width="13" height="18" rx="1.5" className={PART} />),
  table: [10, 18, 26, 34, 42, 50].map((y, i) => (
    <g key={y} className={i === 0 ? REST : PART}>
      <rect x="11" y={y} width="34" height="4" rx="1" />
      <rect x="50" y={y} width="14" height="4" rx="1" />
      <rect x="72" y={y} width="13" height="4" rx="1" />
    </g>
  )),
  binder: <>{pockets(12, 11, 9)}<rect x="47.5" y="6" width="1" height="52" className={REST} />{pockets(53, 11, 9)}</>,
};
export const CardViewDrawing = ({ value }: { value: Settings["cardView"] }) => <Screen>{CARD_VIEW[value]}</Screen>;

// ---------- the backgrounds ----------

const STARS = [[9, 14, 1], [22, 40, 0.7], [31, 10, 0.6], [38, 28, 1.3], [47, 52, 0.8], [55, 16, 0.7], [63, 38, 1], [71, 9, 1.2], [78, 50, 0.6], [86, 26, 0.9], [15, 55, 0.6], [90, 57, 1]];

/** A still hint, in the colour of the chosen game. The real one is behind the page as soon as it is chosen. */
export function BackdropDrawing({ value }: { value: Settings["backdrop"] }) {
  const game = useGame();
  const tint = game ? GAME_COLOR[game] : "var(--primary)";
  const fade = (percent: number) => `color-mix(in oklch, ${tint} ${percent}%, transparent)`;
  const painted = (background: string) => <span className="block size-full" style={{ background }} />;
  const drawings: Readonly<Record<Settings["backdrop"], () => ReactNode>> = {
    none: () => null,
    aurora: () => painted(`radial-gradient(60% 80% at 25% 0%, ${fade(70)}, transparent), radial-gradient(55% 95% at 78% 0%, ${fade(45)}, transparent)`),
    dots: () => painted(`radial-gradient(${fade(75)} 1.5px, transparent 2px) 50% 50% / 11px 11px`),
    silk: () => painted(`repeating-linear-gradient(118deg, ${fade(12)} 0, ${fade(50)} 14px, ${fade(20)} 22px, ${fade(38)} 30px, ${fade(12)} 42px)`),
    galaxy: () => (
      <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice" className="size-full" fill={tint}>
        {STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}
      </svg>
    ),
    topography: () => (
      <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice" className="size-full" fill="none" stroke={tint} strokeWidth="0.9">
        {[1, 0.78, 0.56, 0.34, 0.14].map((scale) => (
          <path key={scale} transform={`translate(38 34) scale(${scale})`} vectorEffect="non-scaling-stroke" d="M-34-6C-30-30-6-32 12-26S44-18 42 2 20 30-4 28-38 16-34-6Z" />
        ))}
        <path d="M74-4C70 8 82 18 100 16M82-4C80 4 88 9 100 8M60 70C66 56 82 48 100 50M72 70C78 62 88 58 100 60" />
      </svg>
    ),
  };
  return drawings[value]();
}
