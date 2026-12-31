"use client";
import { FileJsonIcon, FileSpreadsheetIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cards, everything } from "@/contracts/exports.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { saveFile } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";

const FILES = { everything: { contract: everything, icon: FileJsonIcon }, cards: { contract: cards, icon: FileSpreadsheetIcon } };

/** Saves one of the two files of the person's data. `nothing` when there is nothing to put in it. */
export function ExportButton({ file, nothing = false, className }: { file: keyof typeof FILES; nothing?: boolean; className?: string }) {
  const t = useT("yourData.download");
  const sentence = useSentence();
  const [refused, setRefused] = useState<Parameters<typeof sentence>[0] | null>(null);
  const { contract, icon: Icon } = FILES[file];
  const [save, arriving] = useOnce(async () => {
    setRefused(null);
    const answer = await saveFile(contract, {});
    if (!answer.ok) setRefused(answer.error);
  });
  return (
    <div className={cn("flex flex-col items-start gap-1.5", className)}>
      <Button variant="outline" disabled={nothing} aria-disabled={arriving || undefined} aria-busy={arriving || undefined} onClick={() => void save()}><Icon />{t(file)}</Button>
      {refused && <p role="alert" className="max-w-64 text-xs text-negative">{sentence(refused)}</p>}
    </div>
  );
}
