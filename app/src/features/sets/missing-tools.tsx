"use client";
import { CopyIcon, HeartIcon } from "lucide-react";
import { useId, useState } from "react";
import type { Sent } from "@/components/app/form.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";

type Added = { ok: true; data: { added: number }; changeId: string | null } | Extract<Sent, { ok: false }>;

/** What can be done with everything that is missing: a text to send, or the wishlist. `toWish` are the cards that are not there yet. */
export function MissingTools({ toWish, onCopy, onWish }: { toWish: number; onCopy: (withPrices: boolean) => Promise<void>; onWish: () => Promise<Added> }) {
  const t = useT("sets");
  const id = useId();
  const [withPrices, setWithPrices] = useState(false);
  const [copy, copying] = useOnce(() => onCopy(withPrices));
  const [wish, wishing] = useOnce(async () => {
    const answer = await onWish();
    if (!answer.ok) sayRefused(answer.error);
    else if (answer.changeId) sayWithUndo(t("wish.added", { n: answer.data.added }), answer.changeId);
    return answer;
  }, useBlock());
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:ml-auto">
      <label id={id} className="flex h-7 items-center gap-2 text-xs"><Switch aria-labelledby={id} size="sm" checked={withPrices} onCheckedChange={setWithPrices} />{t("copy.withPrices")}</label>
      <Button variant="outline" size="sm" aria-disabled={copying || undefined} onClick={() => void copy()}><CopyIcon />{t("copy.button")}</Button>
      <Button variant="outline" size="sm" aria-disabled={wishing || toWish === 0 || undefined} onClick={() => { if (toWish > 0) void wish(); }}><HeartIcon />{t(toWish === 0 ? "wish.allThere" : "wish.all")}</Button>
    </div>
  );
}
