"use client";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { CARD_CORNERS } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import type { Settings } from "@/contracts/settings.ts";
import { cn } from "@/lib/utils.ts";

const LIGHT = "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200";

type Hovered = { shiny?: boolean; className?: string; children: ReactNode };

/** What a card in a list does under the mouse, as the person has chosen. */
export function CardHover(props: Hovered) {
  return <HoverEffect {...props} effect={useFrame().settings.cardHover} />;
}

/**
 * The same where nobody is signed in. Only with the style sheet: a page has hundreds of cards, and a canvas for each one
 * would be too much. `shiny` for a foil or a rare card, whose light is stronger.
 */
export function HoverEffect({ effect, shiny = false, className, children }: Hovered & { effect: Settings["cardHover"] }) {
  const card = useRef<HTMLDivElement>(null);
  const move = ({ clientX, clientY, pointerType }: PointerEvent) => {
    if (!card.current || pointerType === "touch") return;
    const { left, top, width, height } = card.current.getBoundingClientRect();
    const x = (clientX - left) / width;
    const y = (clientY - top) / height;
    for (const [name, value] of [["--x", `${x * 100}%`], ["--y", `${y * 100}%`], ["--rx", `${(0.5 - y) * 14}deg`], ["--ry", `${(x - 0.5) * 14}deg`]] as const) card.current.style.setProperty(name, value);
  };
  return (
    <div className={cn("group/hover [perspective:800px]", className)}>
      <div
        ref={card}
        onPointerMove={effect === "glare" || effect === "holo" ? move : undefined}
        className={cn(
          "relative transition-transform duration-200 ease-out motion-reduce:transform-none",
          effect === "lift" && "group-hover/hover:-translate-y-1.5",
          (effect === "glare" || effect === "holo") && "group-hover/hover:[transform:rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))_scale(1.03)]",
        )}
      >
        {children}
        {(effect === "glare" || effect === "holo") && (
          <span
            aria-hidden
            className={cn(LIGHT, "mix-blend-soft-light group-hover/hover:opacity-100")}
            style={{ borderRadius: CARD_CORNERS, background: "radial-gradient(circle at var(--x,50%) var(--y,50%), rgb(255 255 255 / .85), transparent 55%)" }}
          />
        )}
        {effect === "holo" && (
          <span
            aria-hidden
            className={cn(LIGHT, "mix-blend-color-dodge", shiny ? "group-hover/hover:opacity-70" : "group-hover/hover:opacity-30")}
            style={{
              borderRadius: CARD_CORNERS,
              backgroundImage:
                "repeating-linear-gradient(115deg, hsl(0 80% 60% / .5) 0%, hsl(60 80% 60% / .5) 8%, hsl(140 70% 55% / .5) 16%, hsl(200 80% 60% / .5) 24%, hsl(280 80% 65% / .5) 32%, hsl(0 80% 60% / .5) 40%)",
              backgroundSize: "260% 260%",
              backgroundPosition: "var(--x,50%) var(--y,50%)",
              maskImage: "radial-gradient(circle at var(--x,50%) var(--y,50%), black, transparent 75%)",
            }}
          />
        )}
      </div>
    </div>
  );
}
