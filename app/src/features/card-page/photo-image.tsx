"use client";
import { ImageOffIcon } from "lucide-react";
import { useState } from "react";
import { CardBone } from "@/components/app/bones.tsx";
import { picture } from "@/contracts/photos.ts";
import { addressOf } from "@/lib/address-of.ts";
import { cn } from "@/lib/utils.ts";

/** The photo in the page. The shape is behind it, until it has arrived. */
export function SmallPhoto({ photoId }: { photoId: string }) {
  return <span className="bone block size-full"><img src={addressOf(picture, { photoId, size: "small" })} alt="" draggable={false} className="size-full object-cover" /></span>;
}

/** The whole photo. Nobody knows its shape before it arrives, so a card keeps its place. */
export function LargePhoto({ photoId, alt, className }: { photoId: string; alt: string; className: string }) {
  const [answer, setAnswer] = useState<{ of: string; ok: boolean } | null>(null);
  const waits = answer?.of !== photoId;
  if (!waits && !answer.ok) return <span role="img" aria-label={alt} className="grid aspect-[63/88] w-full max-w-60 place-items-center rounded-xl bg-muted text-muted-foreground"><ImageOffIcon /></span>;
  return (
    <>
      {waits && <CardBone className="max-w-90" />}
      <img src={addressOf(picture, { photoId, size: "large" })} alt={alt} onLoad={() => setAnswer({ of: photoId, ok: true })} onError={() => setAnswer({ of: photoId, ok: false })} className={cn(className, waits && "absolute opacity-0")} />
    </>
  );
}
