"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { CopyLine } from "@/components/cards/code-line.tsx";
import type { offer, Row } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";

export type Copies = Extract<z.output<typeof Row>, { kind: "copies" }>;
export type Missing = Extract<z.output<typeof Row>, { kind: "missing" }>;
export type Offered = OutputOf<typeof offer>["items"][number];

/** The normal version says nothing, so only the others are written. */
const told = (version: Copies["version"]) => (version.finish === "normal" && version.edition === "none" && !version.detail && version.size !== "jumbo" ? null : version);

/** Picture, name and the printed line of some copies. In a panel the name is not a link, and in the page of a closed account neither. */
export function CardCell({ copy: { printing, lang, condition, version }, link = false, children }: { copy: Pick<Copies, "printing" | "lang" | "condition" | "version">; link?: boolean; children?: ReactNode }) {
  const words = useT("common");
  const language = useLanguage();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden className="w-9 shrink-0"><CardArt card={printing} size="small" /></span>
      <div className="min-w-0">
        {link ? <CardLink card={printing} className="line-clamp-2 text-sm font-medium" /> : <p className="line-clamp-2 text-sm font-medium"><Name of={printing.name} /></p>}
        <CopyLine copy={{ printing, lang, condition, version: told(version) }} />
        {link && language === "it" && printing.name.lang !== "it" && <p className="text-[11px] text-muted-foreground italic">{words("nameMissing")}</p>}
        {children}
      </div>
    </div>
  );
}

/** The same before it arrives, with one more line on a phone. */
export function CardCellBones() {
  return (
    <div className="flex items-center gap-3">
      <CardBone className="w-9 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Bone className="h-3.5 w-full max-w-44" />
        <Bone className="h-3 w-3/4 max-w-32" />
        <Bone className="h-3 w-14 sm:hidden" />
      </div>
    </div>
  );
}
