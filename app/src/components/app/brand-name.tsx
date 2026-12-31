import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

/** Nine pockets with one card in its place, a page of a binder, and the name. `words` is the class of the name, for where there is no room for it. */
export function BrandName({ words }: { words?: string }) {
  const t = useT("common");
  return (
    <>
      <span aria-hidden className="grid size-7 shrink-0 grid-cols-3 gap-[2px] rounded-md bg-primary p-1">
        {Array.from({ length: 9 }, (_, i) => <i key={i} className={cn("rounded-[1px] bg-primary-foreground", i !== 4 && "opacity-30")} />)}
      </span>
      <span className={cn("title-wide text-sm font-semibold", words)}>{t("appName")}</span>
    </>
  );
}
