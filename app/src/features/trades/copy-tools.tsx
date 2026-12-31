"use client";
import { CopyIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useFrame } from "@/components/app/frame.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { text } from "@/contracts/trades.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { read } from "@/lib/calls.ts";
import { copyText } from "@/lib/copy-text.ts";
import type { Scope } from "@/lib/game.ts";
import type { Lang } from "./choices.ts";
import { textOf } from "./text-of.ts";

/** Copies the whole list as text, not only the page that is open. `empty` when there is nothing to copy, or nobody knows it yet. */
export function CopyTools({ game, lang, empty }: { game: Scope; lang: Lang; empty: boolean }) {
  const t = useT("trades");
  const words = useT("common");
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const id = useId();
  const [withPrices, setWithPrices] = useState(false);
  const [copy, copying] = useOnce(async () => {
    const answer = await read(text, { game, lang });
    if (!answer?.ok) return answer ? sayRefused(answer.error) : undefined;
    const { sets, value, left } = answer.data;
    if (left > 0) return void toast.error(t("tooLong", { n: left }));
    const written = textOf(answer.data, { language, currency, withPrices });
    const cards = new Set(sets.flatMap(({ lines }) => lines.map(({ version }) => version.variantId))).size;
    const done = () => toast.success(t("copied", { copies: words("copies", { n: value.priced + value.unpriced }), cards: words("differentCards", { n: cards }) }), { id: "trades-copy", description: t(withPrices ? "copiedWithPrices" : "copiedFields"), action: null });
    if (await copyText(written)) return void done();
    // Some browsers copy only during a press, and the list arrived after it. This is another press.
    toast(t("ready"), {
      id: "trades-copy",
      duration: Infinity,
      closeButton: true,
      action: { label: t("copyNow"), onClick: (event) => { event.preventDefault(); void copyText(written).then((ok) => (ok ? done() : toast.error(t("failed"), { id: "trades-copy", action: null }))); } },
    });
  });
  return (
    <>
      <label id={id} className="flex h-8 items-center gap-2 pr-2 text-sm"><Switch aria-labelledby={id} size="sm" checked={withPrices} onCheckedChange={setWithPrices} />{t("withPrices")}</label>
      <Button disabled={empty} aria-disabled={copying || undefined} onClick={() => void copy()}><CopyIcon />{t("copy")}</Button>
    </>
  );
}
