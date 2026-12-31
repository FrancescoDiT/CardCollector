"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { Bone } from "@/components/app/bones.tsx";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import { set as setFile } from "@/contracts/images.ts";
import { addressOf } from "@/lib/address-of.ts";
import { cn } from "@/lib/utils.ts";
import { usePicture } from "./use-picture.ts";

type Brief = Pick<z.output<typeof SetBrief>, "setId" | "game" | "code" | "symbol">;

const pictureOf = ({ setId }: Brief, kind: "symbol" | "logo") => addressOf(setFile, { setId, kind });

/** The symbols of Magic have one colour, black, so only their shape is taken, in the colour of the text. */
const inTextColor = (address: string) => ({ mask: `url("${address}") center / contain no-repeat` });

/** The symbol of an expansion beside a text, or its code when there is none. Who does not see it has the name or the code next to it. */
export function SetMark({ set, className }: { set: Brief; className?: string }) {
  const address = set.symbol ? pictureOf(set, "symbol") : null;
  const { place, state, version } = usePicture<HTMLSpanElement>(address);
  if (state === "missing") return <Code of={set} className={className} />;
  const tinted = state === "here" && set.game === "magic";
  return (
    <span ref={place} aria-hidden className={cn("inline-block size-5 shrink-0", className, state === "waiting" && "bone rounded-sm", tinted && "bg-current")} style={tinted ? inTextColor(address!) : undefined}>
      {state === "here" && !tinted && <img key={version} src={address!} alt="" draggable={false} className="size-full object-contain" />}
    </span>
  );
}

/** The logo of an expansion, or its symbol, or its code. `className` gives the box and, with `object-left` or `object-right`, the side of the picture in it. */
export function SetLogo({ set, className }: { set: Brief & { logo: boolean }; className?: string }) {
  const symbol = <Boxed address={set.symbol ? pictureOf(set, "symbol") : null} black={set.game === "magic"} className={className} otherwise={<span className={cn("block", className)}><Code of={set} /></span>} />;
  return <Boxed address={set.logo ? pictureOf(set, "logo") : null} className={className} otherwise={symbol} />;
}

function Boxed({ address, black, className, otherwise }: { address: string | null; black?: boolean; className?: string; otherwise: ReactNode }) {
  const { place, state, version } = usePicture<HTMLSpanElement>(address);
  if (state === "missing") return otherwise;
  return (
    <span ref={place} aria-hidden className={cn("relative block", className)}>
      {state === "waiting" && <Bone className="absolute inset-0" />}
      {state === "here" && <img key={version} src={address!} alt="" draggable={false} className={cn("size-full object-contain [object-position:inherit]", black && "opacity-85 dark:invert")} />}
    </span>
  );
}

function Code({ of: { code }, className }: { of: Brief; className?: string }) {
  if (!code) return null;
  // The size of a symbol would squeeze the code.
  return <span className={cn("collector-line inline-flex shrink-0 items-center rounded-[4px] border px-1 text-[11px] font-semibold uppercase", className, "h-[1.125rem] w-auto")}>{code}</span>;
}
