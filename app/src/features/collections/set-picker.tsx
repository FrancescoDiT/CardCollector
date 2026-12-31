"use client";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { RowBones } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Name } from "@/components/app/name.tsx";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { setsToComplete } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useTyped } from "@/lib/typed.ts";
import type { Goal, OneGame } from "./limits.ts";
import { GameMarks } from "./marks.tsx";

type Answer = OutputOf<typeof setsToComplete>;
const NONE = "none";
const idOf = ({ choice }: Goal) => (choice.kind === "set" ? `set-${choice.setId}` : `custom-${choice.customSetId}`);

const customGoal = ({ customSetId, name, games, cards }: Answer["customSets"][number]): Goal => ({ choice: { kind: "customSet", customSetId }, name, games, cards });
const setGoal = ({ setId, name, game, places }: Answer["expansions"][number]["sets"]["items"][number]): Goal => ({ choice: { kind: "set", setId }, name: name.text, games: [game], cards: places });

/** The set that a collection completes, or none: a custom set, or an expansion that is already out, because the others still grow. `game` keeps only the expansions of that game, and `onNew` starts a custom set with the words of the search as its name. */
export function SetPicker({ id, goal, game, onChange, onNew, describedBy }: {
  id: string;
  goal: Goal | null;
  game: OneGame | null;
  onChange: (goal: Goal | null) => void;
  onNew: (name: string) => void;
  describedBy: string;
}) {
  const t = useT("collections.form");
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        aria-label={`${t("set")}: ${goal?.name ?? t("setNone")}`}
        aria-describedby={describedBy}
        render={<Button type="button" variant="outline" className="h-9 w-full justify-between font-normal" />}
      >
        <span className="flex min-w-0 items-center gap-2">
          {goal && <GameMarks games={goal.games} className="size-3.5" />}
          <span className={goal ? "truncate" : "text-muted-foreground"}>{goal?.name ?? t("setNone")}</span>
        </span>
        <ChevronDownIcon className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t("set")} className="w-(--anchor-width) min-w-72 gap-0 p-0">
        <Sets goal={goal} game={game} onChoose={(next) => { onChange(next); setOpen(false); }} onNew={(name) => { setOpen(false); onNew(name); }} />
      </PopoverContent>
    </Popover>
  );
}

function Sets({ goal, game, onChoose, onNew }: { goal: Goal | null; game: OneGame | null; onChoose: (goal: Goal | null) => void; onNew: (name: string) => void }) {
  const t = useT("collections.form");
  const newSet = useT("customSets")("new");
  const words = useT("common.game");
  const { integer } = useFormat();
  const [active, setActive] = useState("");
  const chosen = goal ? idOf(goal) : NONE;
  const goalsOf = ({ customSets, expansions }: Answer) => [...customSets.map(customGoal), ...expansions.flatMap(({ sets }) => sets.items.map(setGoal))];
  const field = useTyped(
    setsToComplete,
    (text) => ({ game, search: text.trim() }),
    (answer, text) => {
      if (!answer.ok) return;
      const goals = goalsOf(answer.data);
      if (!text.trim() && (active || chosen) === NONE) return onChoose(null);
      const next = goals.find((one) => idOf(one) === (active || (text.trim() ? "" : chosen))) ?? (text.trim() ? goals[0] : undefined);
      if (next) onChoose(next);
    },
  );
  const { data, error, old, again } = field.live;
  const searches = field.text.trim() !== "";
  const goals = data ? goalsOf(data) : [];
  const wait = old || field.waiting;
  // Enter always chooses what is marked: in a search the first set, until the arrows move.
  const marked = active || (searches ? (goals[0] ? idOf(goals[0]) : "") : chosen);
  return (
    <Command shouldFilter={false} value={marked} onValueChange={setActive} label={t("set")}>
      <CommandInput
        value={field.text}
        onValueChange={(next) => { field.type(next); setActive(""); }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault(); // the list would choose by itself, also when it is still the one of the word before
          if (!event.repeat) void field.enter();
        }}
        placeholder={t("setSearch")}
        aria-label={t("setSearch")}
      />
      {error && !data ? <div className="px-3 pb-2"><Failed code={error.code} again={again} /></div> : !data && <Waiting><RowBones rows={5} columns={1} className="px-3 py-1" /></Waiting>}
      <CommandList data-old={wait || undefined} aria-busy={wait || undefined} className="later">
        {data && !searches && <CommandGroup><CommandItem value={NONE} data-checked={goal === null} onSelect={() => onChoose(null)}>{t("setNone")}</CommandItem></CommandGroup>}
        {data && goals.length === 0 && searches && (
          <p role="status" className="px-3 py-6 text-center text-sm">{game ? t("setNotFoundOfGame", { game: words(game) }) : t("setNotFound")}</p>
        )}
        {data && data.customSets.length > 0 && (
          <CommandGroup heading={t("setCustom")}>
            {data.customSets.map((set) => {
              const one = customGoal(set);
              return (
                <CommandItem key={idOf(one)} value={idOf(one)} data-checked={idOf(one) === chosen} onSelect={() => onChoose(one)}>
                  <GameMarks games={set.games} className="size-3.5" />
                  <span className="min-w-0 truncate">{set.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t("setCards", { n: set.cards })}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {data?.expansions.map(({ game, sets }) => sets.items.length > 0 && (
          <CommandGroup key={game} heading={words(game)}>
            {sets.items.map((set) => {
              const one = setGoal(set);
              return (
                <CommandItem key={idOf(one)} value={idOf(one)} data-checked={idOf(one) === chosen} onSelect={() => onChoose(one)}>
                  <GameMarks games={one.games} className="size-3.5" />
                  <span className="min-w-0 truncate"><Name of={set.name} /></span>
                  {set.code && <span className="collector-line shrink-0 text-xs text-muted-foreground">{set.code}</span>}
                </CommandItem>
              );
            })}
            {sets.total > sets.items.length && <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("setFirst", { shown: integer(sets.items.length), n: integer(sets.total) })}</p>}
          </CommandGroup>
        ))}
      </CommandList>
      {/* The list hears Enter wherever it is pressed, and would take the key from the button. */}
      <div onKeyDown={(event) => event.stopPropagation()} className="-mx-1 border-t p-1 pb-0">
        <Button variant="ghost" aria-haspopup="dialog" className="w-full justify-start" onClick={() => onNew(field.text.trim())}>
          <PlusIcon />
          <span className="truncate">{searches ? t("setNewNamed", { name: field.text.trim() }) : newSet}</span>
        </Button>
      </div>
    </Command>
  );
}
