"use client";
import type { ReactNode } from "react";
import { Price } from "@/components/app/amount.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { Layout, Listed, RowProps } from "./checklist.tsx";

export const TABLE: Layout = {
  Frame,
  Page: ({ old, children }) => <TableBody data-old={old || undefined} className="transition-opacity duration-200 data-old:opacity-55">{children}</TableBody>,
  Item: Row,
  Bone: RowBone,
  Whole: ({ children }) => <TableRow><TableCell colSpan={7} className="whitespace-normal">{children}</TableCell></TableRow>,
};

function Frame({ counted, children }: { counted: Listed; children: ReactNode }) {
  const t = useT("sets.column");
  const byVersion = counted === "version";
  return (
    <Table className="[&_td]:py-1.5">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>{t(counted === "chosen" ? "code" : "number")}</TableHead>
          <TableHead>{t("card")}</TableHead>
          <TableHead>{t(byVersion ? "version" : "rarity")}</TableHead>
          <TableHead className="text-right">{t("copies")}</TableHead>
          <TableHead className="text-right">{t(byVersion ? "price" : "priceFrom")}</TableHead>
          <TableHead className="text-right">{t("value")}</TableHead>
          <TableHead><span className="sr-only">{t("wish")}</span></TableHead>
        </TableRow>
      </TableHeader>
      {children}
    </Table>
  );
}

function Row({ row, counted, heart }: RowProps) {
  const { printing, version, copies, value, lowest, otherVersion } = row;
  const t = useT("sets.list");
  const words = useT("common");
  const language = useLanguage();
  const { integer } = useFormat();
  const missing = copies === 0;
  const { name, rarity, number, code } = printing;
  const kind = [rarity?.name, counted === "version" && versionWords(version, language)].filter(Boolean).join(" · ");
  const hints = [language === "it" && name.lang !== "it" && words("nameMissing"), otherVersion && t("otherVersion")].filter(Boolean);
  return (
    <TableRow>
      <TableCell className="collector-line">{counted === "chosen" ? code : number}</TableCell>
      <TableCell>
        <div className="flex items-center gap-3">
          <span aria-hidden className="w-6 shrink-0"><CardArt card={printing} size="small" dimmed={missing} /></span>
          <span className="w-44 min-w-0 sm:w-64">
            <CardLink card={printing} variantId={version.variantId} className={cn("block truncate font-medium", missing && "text-muted-foreground")} />
            {/* On a phone the columns with rarity and copies are out of sight. */}
            <span className="block truncate text-xs text-muted-foreground sm:hidden">{missing && <span className="font-medium text-foreground">{t("missing")}{kind && " · "}</span>}{kind}</span>
            {hints.map((hint, i) => <span key={i} className="block truncate text-xs text-muted-foreground">{hint}</span>)}
          </span>
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground">{kind}</TableCell>
      <TableCell className="text-right tabular-nums">{missing ? t("missing") : integer(copies)}</TableCell>
      <TableCell className="text-right text-muted-foreground"><Price value={lowest} /></TableCell>
      <TableCell className="text-right">{!missing && <Price value={value} />}</TableCell>
      <TableCell className="text-right">{missing && heart(row, counted)}</TableCell>
    </TableRow>
  );
}

function RowBone({ i }: { i: number }) {
  return (
    <TableRow aria-hidden className="hover:bg-transparent">
      <TableCell><Bone className="h-3.5 w-8" /></TableCell>
      <TableCell>
        <div className="flex items-center gap-3"><CardBone className="w-6 shrink-0" /><span className="w-44 sm:w-64"><Bone className="h-3.5" style={{ width: widthOf(i) }} /></span></div>
      </TableCell>
      <TableCell><Bone className="h-3.5 w-24" /></TableCell>
      {["copies", "price", "value"].map((column) => <TableCell key={column}><Bone className="ml-auto h-3.5 w-12" /></TableCell>)}
      <TableCell />
    </TableRow>
  );
}
