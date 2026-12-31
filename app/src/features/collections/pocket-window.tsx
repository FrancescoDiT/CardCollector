"use client";
import { XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useMemo } from "react";
import { RowBones } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import type { CardPocket } from "@/components/binder/pockets.ts";
import { LangTag } from "@/components/cards/card-tile.tsx";
import { Button } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { kinds } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useT } from "@/i18n/use-t.ts";
import { Around, useBlock, useOnce } from "@/lib/block.tsx";
import { useLive } from "@/lib/live.tsx";
import { Counter, useInside, useTakeOut } from "./inside.tsx";
import { useScreen } from "./screen.ts";

/** The place of a button. When it goes away with its card, which fades in a layer that nobody can press, it is the last one it had. */
function placeOf(button: HTMLElement) {
  let last = button.getBoundingClientRect();
  return {
    contextElement: button,
    getBoundingClientRect: () => {
      if (button.isConnected && !button.closest("[inert]")) last = button.getBoundingClientRect();
      return last;
    },
  };
}

/** How many copies of each language and condition one pocket holds. The free ones of the same version are here too, so a press too many can be corrected. */
export function PocketWindow({ pocket, button, open, onClose }: { pocket: CardPocket; button: HTMLElement; open: boolean; onClose: () => void }) {
  const t = useT("collections.pocket");
  const words = useT("common.action");
  const place = useMemo(() => placeOf(button), [button]);
  return (
    <Popover modal="trap-focus" open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <PopoverContent anchor={place} finalFocus={() => (button.isConnected && !button.closest("[inert]") ? button : false)} className="w-auto max-w-[calc(100vw-2rem)] min-w-64">
        <PopoverTitle className="mr-8 line-clamp-2 max-w-64">{t("title", { name: pocket.printing.name.text })}</PopoverTitle>
        <Kinds pocket={pocket} onClose={onClose} />
        <PopoverClose render={<Button variant="ghost" size="icon-xs" className="absolute top-1.5 right-1.5" aria-label={words("close")} title={words("close")} />}><XIcon /></PopoverClose>
      </PopoverContent>
    </Popover>
  );
}

function Kinds({ pocket: { version: { variantId }, printing }, onClose }: { pocket: CardPocket; onClose: () => void }) {
  const { collectionId } = useScreen();
  const live = useLive(kinds, { collectionId, variantId });
  const { data, error, again } = live;
  // Without copies the pocket is empty, and there is nothing left to choose.
  const gone = data !== null && data.kinds.every(({ copies }) => copies === 0);
  const close = useEffectEvent(onClose);
  useEffect(() => { if (gone) close(); }, [gone]);
  if (!data) return error ? <Failed code={error.code} again={again} /> : <Waiting><RowBones rows={2} columns={2} /></Waiting>;
  const name = printing.name.text;
  return (
    <Around value={live}>
      <ul className="flex flex-col gap-2">
        {data.kinds.map((kind) => <Kind key={kind.holdingId} kind={kind} name={name} rarity={data.rarityTells ? printing.rarity?.name : undefined} />)}
      </ul>
      <All name={name} holdingIds={data.kinds.filter(({ copies }) => copies > 0).map(({ holdingId }) => holdingId)} onDone={onClose} />
    </Around>
  );
}

function Kind({ kind, name, rarity }: { kind: OutputOf<typeof kinds>["kinds"][number]; name: string; rarity?: string }) {
  const t = useT("collections.table");
  const words = useT("common");
  const { value, left, change } = useInside(kind, name);
  const { lang, condition } = kind;
  return (
    <li className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm">
          <LangTag lang={lang} />
          <abbr title={words(`condition.${condition}`)} className="no-underline">{condition}</abbr>
          {rarity && <span className="truncate">{rarity}</span>}
        </p>
        <p className="text-[11px] text-muted-foreground">{t("free", { n: left })}</p>
      </div>
      <Counter value={value} max={value + left} name={`${name}, ${words(`language.${lang}`)}, ${words(`condition.${condition}`)}`} onChange={change} />
    </li>
  );
}

function All({ name, holdingIds, onDone }: { name: string; holdingIds: readonly string[]; onDone: () => void }) {
  const t = useT("collections.pocket");
  const takeOut = useTakeOut();
  const [send, off] = useOnce(async () => {
    const answer = await takeOut(name, holdingIds);
    if (answer.ok) onDone();
    return answer;
  }, useBlock());
  return <Button variant="outline" size="sm" aria-disabled={off || undefined} onClick={() => { if (holdingIds.length > 0) void send(); }}>{t("all")}</Button>;
}
