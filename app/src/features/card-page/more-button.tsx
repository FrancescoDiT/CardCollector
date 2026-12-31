import { Button } from "@/components/ui/button";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";

/** The next page of a list, as long as there is one. */
export function MoreButton({ total, shown, onMore }: { total: number; shown: number; onMore: () => void }) {
  const t = useT("history");
  const left = total - shown * PAGE_SIZE;
  return left > 0 && <div className="mt-4 flex justify-center"><Button variant="outline" size="sm" onClick={onMore}>{t("more", { n: Math.min(PAGE_SIZE, left) })}</Button></div>;
}
