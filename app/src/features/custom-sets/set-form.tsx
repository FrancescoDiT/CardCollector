"use client";
import { ArrowDownWideNarrowIcon, LayoutGridIcon, SearchIcon, Undo2Icon } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import type { z } from "zod";
import { Form, Refused, SendButton, TextField } from "@/components/app/form.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Question } from "@/components/app/window.tsx";
import { LeavingList } from "@/components/cards/leaving-list.tsx";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { OutputOf } from "@/contracts/core.ts";
import { MAX_CARDS, type draft } from "@/contracts/custom-sets.ts";
import type { cardsDoNotFit } from "@/contracts/errors.ts";
import { Game } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useSender } from "@/lib/calls.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { useMedia } from "@/lib/use-media.ts";
import { cn } from "@/lib/utils.ts";
import { SORTS, sorted, useCardList, type Card, type Sort } from "./card-list.ts";
import { CardSearch } from "./card-search.tsx";
import { ChosenCards } from "./chosen-cards.tsx";
import type { Handle, Opened } from "./custom-set-window.tsx";
import { sayOfSet } from "./say-of-set.ts";

const NAME_LENGTH = 40;
const NAME_FIELD = "custom-set-name";
const START = "custom-set-start";
/** Wide enough for the search beside the cards. */
const WIDE = "(min-width: 768px)";
type Tab = "cards" | "search";

const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/** `customSetId` is the set to change, or null for a new one. */
export function SetForm({ ref, first, customSetId, name: suggested, doors, onCreated, onDone }: Omit<Opened, "from"> & {
  ref: Ref<Handle>;
  first: OutputOf<typeof draft>;
  customSetId: string | null;
  onDone: () => void;
}) {
  const t = useT("customSets");
  const action = useT("common.action");
  const { integer } = useFormat();
  const language = useLanguage();
  const wide = useMedia(WIDE, true);
  const touch = useMedia("(pointer: coarse)", false);
  const create = useSender(doors.onCreate);
  const update = useSender(doors.onUpdate);
  const [begun] = useState(() => ({ name: (suggested || first.name).slice(0, NAME_LENGTH), description: first.description }));
  const [name, setName] = useState(begun.name);
  const [description, setDescription] = useState(begun.description);
  const { cards, changed: newList, canUndo, undo, change, add, takeOut } = useCardList(first.cards);
  const [tab, setTab] = useState<Tab>("cards");
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState<z.output<typeof cardsDoNotFit> | null>(null);
  const [asking, setAsking] = useState(false);
  const [said, say] = useState("");
  const [coming, setComing] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const chosen = useKeptFocus<HTMLElement>(); // the button "Undo" goes away with the last change

  const clean = name.trim();
  const nameError = clean && first.otherNames.some((other) => same(other, name)) ? t("window.nameTaken") : tried && !clean ? t("window.nameRequired") : undefined;
  const noCards = tried && cards.length === 0;
  const full = t("window.full", { n: integer(MAX_CARDS) });
  const changed = newList || name !== begun.name || description !== begun.description;
  useImperativeHandle(ref, () => ({ changed }), [changed]);

  // The window has opened before its content was there. A set that already has a name is opened for its cards.
  useEffect(() => {
    if (pressedWithFinger()) return;
    const frame = requestAnimationFrame(() => (begun.name && matchMedia(WIDE).matches ? search.current : document.getElementById(NAME_FIELD))?.focus());
    return () => cancelAnimationFrame(frame);
  }, [begun]);

  /** Shows a part of the window and puts the keyboard in it. */
  const goTo = (part: Tab, field: () => HTMLElement | null) => {
    flushSync(() => setTab(part));
    field()?.focus();
  };
  const toCards = () => (wide ? search.current : document.getElementById(START))?.focus();

  const put = (some: readonly Card[]) => {
    const inside = new Set(cards.map(({ printingId }) => printingId));
    const news = some.filter(({ printingId }) => !inside.has(printingId)).length;
    const n = Math.min(news, MAX_CARDS - cards.length);
    add(some);
    say([n > 0 && (some.length === 1 ? t("said.added", { name: some[0]!.name.text }) : t("said.addedMany", { n })), n < news && full].filter(Boolean).join(". "));
  };
  const remove = (printingIds: readonly string[]) => {
    takeOut(printingIds);
    say(t("said.removedMany", { n: printingIds.length }));
  };
  const toggle = (card: Card) => {
    if (!cards.some(({ printingId }) => printingId === card.printingId)) return put([card]);
    takeOut([card.printingId]);
    say(t("said.removed", { name: card.name.text }));
  };
  const sort = (by: Sort) => {
    change((now) => sorted(now, by, language));
    say(t("said.sorted"));
  };

  /** `agreed` is how many copies the person lets go. */
  const save = async (agreed = 0) => {
    setTried(true);
    if (!clean || nameError) return void setTab("cards");
    if (cards.length === 0) {
      flushSync(() => setTab("cards"));
      return void toCards();
    }
    const values = { name: clean, description: description.trim(), cards: cards.map(({ printingId }) => printingId) };
    const answer = customSetId ? await update({ customSetId, ...values, leaving: agreed }) : await create(values);
    if (!answer.ok) {
      if (answer.error.code === "nameTaken") setTab("cards");
      // With the set its page goes away too, and this window with it: the message stays. Over a collection the window stays, and can save when the set is back.
      if (answer.error.code === "notFound" && customSetId) return void toast.error(t("window.gone", { name: first.name }));
      if (answer.error.code !== "cardsDoNotFit") return answer;
      setLeaving(answer.error.details);
      setAsking(true);
      return undefined;
    }
    setAsking(false);
    onDone();
    const { data, changeId } = answer;
    if ("customSetId" in data) onCreated?.({ customSetId: data.customSetId, name: clean, games: Game.options.filter((game) => cards.some((card) => card.game === game)), cards: cards.length }, changeId!);
    else if (changeId) {
      const saved = t(data.copies > 0 ? "saved.out" : "saved.alone", { name: clean, n: data.copies });
      sayOfSet(customSetId!, data.collections > 1 ? t("saved.follow", { saved, n: integer(data.collections) }) : saved, changeId);
    }
    return answer;
  };

  const fields = (
    <div className="grid shrink-0 gap-3 p-4 pt-0 sm:grid-cols-2 sm:gap-4">
      <TextField id={NAME_FIELD} label={t("window.name")} value={name} onChange={setName} error={nameError} placeholder={t("window.nameExample")} maxLength={NAME_LENGTH} autoComplete="off" required />
      <TextField
        id="custom-set-description"
        label={<span>{t("window.description")} <span className="font-normal text-muted-foreground">{t("window.optional")}</span></span>}
        value={description}
        onChange={setDescription}
        placeholder={t("window.descriptionExample")}
        maxLength={160}
        autoComplete="off"
      />
    </div>
  );

  return (
    <>
      <Form onSend={() => save()} at={{ nameTaken: NAME_FIELD }} className="min-h-0 flex-1 gap-0">
        {wide ? fields : (
          <div className="shrink-0 px-4 pb-4">
            <Segmented<Tab>
              label={t("window.parts")}
              value={tab}
              onChange={setTab}
              className="flex *:flex-1 *:justify-center"
              options={[{ value: "cards", label: t("window.cardsPart", { n: integer(cards.length) }) }, { value: "search", label: t("window.searchPart") }]}
            />
          </div>
        )}
        <div className="min-h-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_17rem] md:grid-rows-[minmax(0,1fr)] md:border-t lg:grid-cols-[minmax(0,1fr)_21rem]">
          <section aria-label={t("window.searchPart")} className={cn("flex h-full min-h-0 flex-col px-4 md:pt-4", !wide && tab !== "search" && "hidden")}>
            <CardSearch input={search} chosen={cards} onToggle={toggle} onAdd={put} onRemove={remove} onWait={setComing} />
          </section>
          <section
            ref={chosen}
            tabIndex={-1}
            aria-label={t("chosen.title")}
            className={cn("flex h-full min-h-0 flex-col outline-none md:border-l", !wide && "scroll-pt-10 overflow-y-auto overscroll-contain [overflow-anchor:none]", !wide && tab !== "cards" && "hidden")}
          >
            {!wide && fields}
            <div className="sticky top-0 z-10 flex min-h-10 shrink-0 items-center gap-1 bg-popover px-4 md:mt-2">
              <h3 className="mr-auto text-sm font-medium tabular-nums">{t("chosen.count", { n: cards.length })}</h3>
              {canUndo && <Button variant="ghost" size="sm" onClick={() => { undo(); say(t("said.undone")); }}><Undo2Icon />{action("undo")}</Button>}
              {cards.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="-mr-2" />}><ArrowDownWideNarrowIcon />{t("chosen.sort")}</DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-auto">
                    {SORTS.map((by) => <DropdownMenuItem key={by} onClick={() => sort(by)}>{t(`chosen.${by}`)}</DropdownMenuItem>)}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <div className={cn("px-4 pb-4", wide && "min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]")}>
              {first.leftOut > 0 && <p className="pb-3 text-xs">{t("window.leftOut", { n: first.leftOut })}</p>}
              {cards.length > 1 && <p className="pb-3 text-xs text-muted-foreground">{t(touch ? "chosen.hold" : "chosen.drag")}</p>}
              {cards.length === 0 && (
                <Empty className={cn("border", noCards && "border-destructive")}>
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><LayoutGridIcon /></EmptyMedia>
                    <EmptyTitle>{t("chosen.none")}</EmptyTitle>
                    {noCards ? <p role="alert" className="text-xs text-destructive">{t("chosen.required")}</p> : <EmptyDescription>{t("chosen.noneText")}</EmptyDescription>}
                  </EmptyHeader>
                  {!wide && <EmptyContent><Button id={START} onClick={() => goTo("search", () => search.current)}><SearchIcon />{t("search.start")}</Button></EmptyContent>}
                </Empty>
              )}
              <ChosenCards cards={cards} visible={wide || tab === "cards"} onChange={change} say={say} onEmpty={toCards} />
            </div>
          </section>
        </div>
        <div className="flex shrink-0 flex-col gap-3 border-t bg-muted/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:rounded-b-xl">
          {cards.length === MAX_CARDS && <p className="text-xs">{full}</p>}
          <Refused />
          <div className="flex justify-end gap-2 max-sm:*:flex-1">
            <DialogClose render={<Button variant="outline" />}>{action("cancel")}</DialogClose>
            {/* What is saved has every card that was asked for. */}
            <SendButton off={coming}>{customSetId ? action("save") : t("window.create")}</SendButton>
          </div>
        </div>
        <p role="status" className="sr-only">{said}</p>
      </Form>
      {/* Outside the form: what is confirmed in this window would also send it. */}
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={leaving && leaving.collections.length > 1
          ? t("leave.titleMany", { n: integer(leaving.copies), collections: integer(leaving.collections.length) })
          : t("leave.title", { n: leaving?.copies ?? 0, collection: leaving?.collections[0]?.name ?? "" })}
        text={t("leave.text", { n: leaving?.copies ?? 0 })}
        yes={t("leave.yes", { n: leaving?.copies ?? 0 })}
        onYes={() => save(leaving!.copies)}
      >
        {leaving && <LeavingList leaving={leaving} />}
      </Question>
    </>
  );
}
