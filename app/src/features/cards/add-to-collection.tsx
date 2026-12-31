"use client";
import { FolderPlusIcon } from "lucide-react";
import { useState } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { RowBones } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Segmented } from "@/components/app/segmented.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { takingCopies } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { TakesMark } from "@/features/collections/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { CollectionMark } from "./labels.tsx";
import { OPTION, WINDOW, type Moves } from "./put-away.tsx";
import { useScreen } from "./screen.ts";

type Taking = OutputOf<typeof takingCopies>["collections"][number];
/** The server puts in the free copies up to this number, so with the largest one it is all of them. */
const EACH = 1;
const ALL = 9999;

/** Puts free copies in a collection, one of each card or all of them. */
export function AddToCollection({ holdingIds, numbers, done }: Moves) {
  const t = useT("cards.add");
  const go = useT("collections.lost")("go");
  const { doors: { onPutIn } } = useScreen();
  const putIn = useSender(onPutIn);
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(EACH);
  const { data, error, old, again } = useLive(takingCopies, open ? { holdingIds } : null);
  const [add, adding] = useOnce(async ({ collectionId, name }: Taking) => {
    const answer = await putIn({ collectionId, cards: holdingIds.map((holdingId) => ({ holdingId, quantity })) });
    if (answer.ok) {
      sayWithUndo(t("done", { n: answer.data.copies, name }), answer.changeId!);
      setOpen(false);
      done();
    } else sayRefused(answer.error);
    return answer;
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger disabled={!numbers} render={<Button />}><FolderPlusIcon />{t("title")}</PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} className={WINDOW}>
        <div className="flex flex-col gap-2">
          <PopoverTitle>{t("title")}</PopoverTitle>
          <Segmented label={t("amount")} value={quantity} onChange={setQuantity} options={[{ value: EACH, label: t("each") }, { value: ALL, label: t("all") }]} className="self-start" />
        </div>
        {error && !data ? <Failed code={error.code} again={again} /> : !data ? <Waiting><RowBones rows={3} columns={1} picture /></Waiting> : data.collections.length === 0 ? (
          <>
            <p className="text-muted-foreground">{t("none")}</p>
            <AppLink href="/collections" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>{go}</AppLink>
          </>
        ) : (
          <ul data-old={old || undefined} className="later -mx-1.5 flex max-h-72 flex-col overflow-y-auto [scrollbar-width:thin]">
            {data.collections.map((one) => (
              <li key={one.collectionId}>
                <OneCollection one={one} copies={quantity === EACH ? one.oneOfEach : one.everyFree} out={holdingIds.length - one.takesCards} off={adding} onPress={() => void add(one)} />
              </li>
            ))}
          </ul>
        )}
        {numbers && numbers.copies > numbers.free && <p className="border-t pt-2.5 text-xs text-pretty text-muted-foreground">{t("staying", { n: numbers.copies - numbers.free })}</p>}
      </PopoverContent>
    </Popover>
  );
}

function OneCollection({ one: { name, hue, takes }, copies, out, off, onPress }: { one: Taking; copies: number; out: number; off: boolean; onPress: () => void }) {
  const t = useT("cards.add");
  const games = useT("common.game");
  const only = takes.kind === "game" ? games(takes.game) : takes.kind === "set" ? takes.set.name.text : takes.kind === "customSet" ? takes.customSet.name : null;
  return (
    <button type="button" disabled={copies === 0} aria-disabled={off || undefined} onClick={onPress} className={OPTION}>
      <CollectionMark hue={hue} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-xs text-muted-foreground">{t("copies", { n: copies })}</span>
        {out > 0 && <span className="block text-xs text-muted-foreground">{t("out", { n: out })}</span>}
      </span>
      {only !== null && (
        <span className="flex max-w-26 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          {/* With more games there would be no room left for the name of the set. */}
          {!(takes.kind === "customSet" && takes.customSet.games.length !== 1) && <TakesMark takes={takes} className="size-3.5" />}
          <span className="line-clamp-2">{t("only", { name: only })}</span>
        </span>
      )}
    </button>
  );
}
