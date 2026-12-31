"use client";
import { FileUpIcon } from "lucide-react";
import { AppLink } from "@/components/app/app-link.tsx";
import { WordsBone } from "@/components/app/bones.tsx";
import { buttonVariants } from "@/components/ui/button";
import type { OutputOf } from "@/contracts/core.ts";
import type { summary } from "@/contracts/exports.ts";
import { ExportButton } from "@/features/exports/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { Row } from "./controls.tsx";

/** The files of the person's data. Without `known` the numbers are still on their way, and the buttons already work. */
export function DataRows({ known }: { known?: OutputOf<typeof summary> }) {
  const t = useT("yourData");
  const words = useT("common.nav");
  const [copies, kinds] = [t("everything.hint", { copies: known?.copies ?? 0 }), t("cards.hint", { kinds: known?.kindsOfCopy ?? 0 })];
  return (
    <div className="divide-y">
      <Row name={t("everything.title")} hint={!known ? <WordsBone text={copies} /> : known.nothing ? t("everything.nothing") : copies}>
        <ExportButton file="everything" nothing={known?.nothing} className="sm:items-end sm:text-right" />
      </Row>
      <Row name={t("cards.title")} hint={!known ? <WordsBone text={kinds} /> : known.kindsOfCopy === 0 ? t("cards.nothing") : kinds}>
        <ExportButton file="cards" nothing={known?.kindsOfCopy === 0} className="sm:items-end sm:text-right" />
      </Row>
      <Row name={t("import.title")} hint={t("import.hint")}>
        <AppLink href="/cards/import" className={cn(buttonVariants({ variant: "outline" }))}><FileUpIcon />{words("import")}</AppLink>
      </Row>
    </div>
  );
}
