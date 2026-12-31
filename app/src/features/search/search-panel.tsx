"use client";
import { XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, type KeyboardEvent, type RefObject } from "react";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { everything } from "@/contracts/catalogue.ts";
import { useT } from "@/i18n/use-t.ts";
import { useGame, withGame } from "@/lib/game.ts";
import { useTyped } from "@/lib/typed.ts";
import { cn } from "@/lib/utils.ts";
import { wordsOf } from "@/lib/words.ts";
import { openedBefore, rememberOpened } from "./opened-before.ts";
import type { Row } from "./rows.tsx";
import { useGroups, type Found, type Group, type GroupName } from "./use-groups.tsx";

/** Shorter than in the other searches: the first results are here 200 ms after the last letter. */
const PAUSE = 100;

/** Every row with its own value, because the same page can also be among the last ones opened. */
const valued = (groups: readonly Group[]) => groups.flatMap(({ name, rows }) => rows.map((row) => ({ row, value: `${name}/${row.key}` })));

/** The field with its results. Each opening starts from an empty one. `shown` is false while the window goes away. */
export function SearchPanel({ field: input, shown, close }: { field: RefObject<HTMLInputElement | null>; shown: boolean; close: () => void }) {
  const t = useT("search");
  const words = useT("common.action");
  const router = useRouter();
  const game = useGame();
  const [before] = useState(openedBefore);
  const { here, there, lastOpened, always, last, saved, reading } = useGroups(before);
  const [moved, setMoved] = useState<string | null>(null); // the row chosen with the arrows or with the pointer. Until then it is the first one
  const [entered, setEntered] = useState<{ found: Found; text: string } | null>(null); // the answer to the words with which Enter was pressed

  const open = (row: Row | undefined) => {
    if (!row || !shown) return; // closed by the first press of two, or by Escape while Enter was waiting for its answer
    close();
    row.run?.();
    if (!row.href) return;
    if (!row.key.startsWith("action:")) rememberOpened(row.key);
    router.push(withGame(row.href, game));
  };
  const chosenIn = (groups: readonly Group[]) => {
    const all = valued(groups);
    return all.find(({ value }) => value === moved) ?? all[0];
  };

  const field = useTyped(
    everything,
    (text) => (wordsOf(text).length > 0 ? { query: text.trim(), game } : null),
    (answer, text) => { if (answer.ok) setEntered({ found: answer.data, text }); },
    PAUSE,
  );
  const searching = wordsOf(field.text).length > 0;
  const { data } = field.live;
  const old = searching && !field.right;

  // Enter can come before the saved filters too, and one of them can be the result.
  const known = saved.data !== null || saved.error !== null;
  const openEntered = useEffectEvent(() => { if (entered) open(chosenIn([...there(entered.found, entered.text), ...here(entered.text)])?.row); });
  useEffect(() => { if (entered && known) openEntered(); }, [entered, known]);

  const read = searching ? (data ? there(data, field.text) : []) : reading ? [] : lastOpened();
  const own = searching ? here(field.text) : always;
  const all = valued([...read, ...own]);
  const chosen = chosenIn([...read, ...own]);
  const failed = [searching ? field.live : last, saved].filter(({ error }) => error !== null);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault(); // the list would open what is marked, also when it is still a result of the word before
    if (event.repeat) return;
    event.currentTarget.click(); // the page behind writes its address at a press, and before another one opens (useAddress)
    if ((known && !reading && !old) || valued(own).some(({ value }) => value === moved)) open(chosen?.row);
    else void field.enter();
  };

  const listed = (group: Group) => group.rows.length > 0 && (
    <CommandGroup key={group.name} heading={t(`group.${group.name}`)}>
      {valued([group]).map(({ row, value }) => (
        <CommandItem key={value} value={value} onSelect={() => open(row)} className="cursor-pointer [&>svg:last-child]:hidden">
          <span className="flex w-8 shrink-0 justify-center text-muted-foreground">{row.icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{row.text}</span>
            {row.detail && <span className="collector-line block truncate text-xs">{row.detail}</span>}
          </span>
          {row.end && <CommandShortcut className="shrink-0 tracking-normal">{row.end}</CommandShortcut>}
        </CommandItem>
      ))}
    </CommandGroup>
  );

  return (
    // The results are chosen and in order already: the list only moves among them. When the marked row goes away it marks the first one by itself, and that is not a choice.
    <Command shouldFilter={false} vimBindings={false} loop label={t("title")} value={chosen?.value ?? ""} onValueChange={(value) => setMoved(value === all[0]?.value ? null : value)}>
      <DialogTitle className="sr-only">{t("title")}</DialogTitle>
      <div className="flex items-center">
        <div className="min-w-0 flex-1">
          <CommandInput
            ref={input}
            value={field.text}
            onValueChange={(text) => { field.type(text); setMoved(null); setEntered(null); }}
            onKeyDown={onKeyDown}
            maxLength={100}
            placeholder={t("placeholder")}
            className="max-sm:text-base"
          />
        </div>
        <DialogClose render={<Button variant="ghost" size="icon" aria-label={words("close")} title={words("close")} className="mt-1 sm:hidden" />}><XIcon /></DialogClose>
      </div>
      <p role="status" className="sr-only">{searching && field.right && (all.length > 0 ? t("count", { n: all.length }) : t("none", { query: field.text.trim() }))}</p>
      {failed[0] && <div className="px-3 pt-2"><Failed code={failed[0].error!.code} again={() => failed.forEach(({ again }) => again())} /></div>}
      <CommandList label={t("results")} aria-busy={old || undefined} className="mt-1 max-h-[min(28rem,60svh)]">
        {searching && !data && field.live.error === null && <GroupBones name="owned" keys={["card:", "card:", "card:"]} />}
        {!searching && reading && <GroupBones name="before" keys={before} />}
        <div data-old={old || undefined} className="later">{read.map(listed)}</div>
        {own.map(listed)}
        {searching && field.right && all.length === 0 && (
          <div className="px-4 py-6 text-center text-sm">
            <p className="font-medium wrap-anywhere">{t("none", { query: field.text.trim() })}</p>
            <p className="mt-1 text-muted-foreground">{t("noneHint")}</p>
          </div>
        )}
      </CommandList>
      <p aria-hidden className="hidden items-center gap-4 border-t px-3 pt-2 pb-1 text-xs text-muted-foreground sm:flex">
        <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd>{t("keys.move")}</span>
        <span className="flex items-center gap-1.5"><Kbd>↵</Kbd>{t("keys.open")}</span>
        <span className="flex items-center gap-1.5"><Kbd>Esc</Kbd>{t("keys.close")}</span>
      </p>
    </Command>
  );
}

/** A group that is on its way. The kind of each row gives its height. */
function GroupBones({ name, keys }: { name: GroupName; keys: readonly string[] }) {
  const t = useT("search.group");
  return (
    <div aria-hidden className="waiting p-1">
      <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{t(name)}</p>
      {keys.map((key, row) => {
        const card = key.startsWith("card:");
        const twoLines = card || /^(set|customSet|filter):/.test(key);
        return (
          <div key={row} className="flex items-center gap-2 px-2 py-1.5">
            <span className="flex w-8 shrink-0 justify-center">{card ? <CardBone /> : <Bone className="size-4" />}</span>
            <span className={cn("flex flex-1 flex-col justify-center gap-2", twoLines ? "h-9" : "h-5")}>
              <Bone className="h-3.5" style={{ width: `calc(${widthOf(row)} * 0.5)` }} />
              {twoLines && <Bone className="h-3 w-3/5" />}
            </span>
          </div>
        );
      })}
    </div>
  );
}
