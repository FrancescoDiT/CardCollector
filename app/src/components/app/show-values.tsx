import { EyeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { useSave } from "./use-save.ts";

/** An amount cannot be written while the values are hidden: in the field it could be read. This says why, and shows them. */
export function ShowValues({ text, className }: { text: string; className?: string }) {
  const save = useSave();
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground", className)}>
      <p>{text}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => void save({ hideValues: false })}><EyeIcon />{useT("common.values")("show")}</Button>
    </div>
  );
}
