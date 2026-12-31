"use client";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EstimateTag, LeftOut, TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { useDayOf } from "@/components/app/moment.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Meter, SplitBar } from "@/components/charts/bars.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { Legend } from "@/components/charts/legend.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { PlacePicker } from "@/features/places/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { readAfter, useBlock, useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { EditSet } from "./edit-set.tsx";
import { gamesOf, setIn } from "./limits.ts";
import { allOrSome, colorOf, GameMarks } from "./marks.tsx";
import { useScreen, type One } from "./screen.ts";

const OVERVIEW = "grid gap-(--space-gap) lg:grid-cols-[3fr_2fr]";
/** Beside another panel the facts are in two rows, as high as that one. */
const factsBody = (beside: boolean) => cn("flex flex-col justify-center", beside ? "max-lg:@container" : "@container");
/** In one row where they fit, or in two. Rows that break by themselves would change with the amount. A row with the tag below the amount always has the room for it, so nothing under it moves. */
const FACTS =
  "grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-[repeat(3,auto)] sm:grid-rows-[5.125rem_auto] sm:justify-between sm:gap-y-1 sm:*:col-span-1 sm:*:last:col-span-2 @[44rem]:grid-cols-[repeat(5,auto)] @[44rem]:grid-rows-[5.125rem] @[44rem]:*:whitespace-nowrap @[44rem]:*:last:col-span-1 @[50rem]:grid-rows-none";
const AMOUNT = "mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 @[44rem]:flex-col @[44rem]:items-start @[50rem]:flex-row @[50rem]:flex-nowrap @[50rem]:items-center";
/** What is missing, in one line or in two: with the room for two, the cards below stay where they are. */
const LEFT = "mt-2.5 min-h-8 text-xs text-muted-foreground @[44rem]:min-h-0";
const LABEL = "text-xs text-muted-foreground";

export function Overview({ collection }: { collection: One }) {
  const { goal, takes, copies } = collection;
  const { asked: { game } } = useScreen();
  const split = takes.kind === "all" && game === null && copies > 0;
  return (
    <div className={OVERVIEW}>
      <Facts collection={collection} beside={goal !== null || split} />
      {goal && <GoalPanel collection={collection} goal={goal} />}
      {split && <GameSplit games={collection.games} />}
    </div>
  );
}

function Facts({ collection: { takes, copies, cards, value, createdAt, collectionId, name, place }, beside }: { collection: One; beside: boolean }) {
  const t = useT("collections");
  const words = useT("common");
  const { integer, dayMedium } = useFormat();
  const dayOf = useDayOf();
  const games = gamesOf(takes);
  return (
    <Panel className={beside ? undefined : "lg:col-span-2"} bodyClassName={factsBody(beside)}>
      <dl className={FACTS}>
        <div className="col-span-2">
          <dt className={LABEL}>{words("value")}</dt>
          <dd className={AMOUNT}>
            <TotalAmount total={value} counted className={value.priced > 0 || copies === 0 ? "text-4xl font-semibold tracking-tight" : "text-xl"} />
            {value.priced > 0 && <EstimateTag />}
          </dd>
        </div>
        <div>
          <dt className={LABEL}>{t("copies")}</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{integer(copies)}</dd>
          <dd className={LABEL}>{words("differentCards", { n: cards })}</dd>
        </div>
        <div>
          <dt className={LABEL}>{t("form.takes")}</dt>
          <dd className="mt-2 flex items-center gap-1.5 text-sm font-medium">
            <GameMarks games={allOrSome(games)} />
            {takes.kind === "set" || takes.kind === "customSet" ? t("detail.takesSet") : words(`game.${takes.kind === "game" ? takes.game : "all"}`)}
          </dd>
        </div>
        <div>
          <dt className={LABEL}>{t("detail.created")}</dt>
          <dd className="mt-2 text-sm font-medium"><time dateTime={createdAt}>{dayMedium(dayOf(createdAt))}</time></dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className={LABEL}>{t("detail.place")}</dt>
          <dd className="mt-1"><Where collectionId={collectionId} name={name} place={place} /></dd>
        </div>
      </dl>
      {value.unpriced > 0 && <p className={`mt-4 ${LABEL}`}><LeftOut total={value} /></p>}
    </Panel>
  );
}

/** Where the binder is in the house. A choice is seen at once. */
function Where({ collectionId, name, place }: Pick<One, "collectionId" | "name" | "place">) {
  const t = useT("collections");
  const none = useT("places")("none");
  const { doors } = useScreen();
  const block = useBlock();
  const send = useSender(doors.onUpdate);
  const [ahead, setAhead] = useState<{ place: One["place"]; seen: unknown } | null>(null);
  const reading = useRef(block.asked);
  useLayoutEffect(() => { reading.current = block.asked; });
  if (ahead?.seen && readAfter(block, ahead.seen)) setAhead(null);
  const choose = async (next: One["place"]) => {
    setAhead({ place: next, seen: null });
    const answer = await send({ collectionId, placeId: next?.placeId ?? null });
    setAhead(answer.ok ? { place: next, seen: reading.current } : null);
    if (!answer.ok) sayRefused(answer.error);
    else if (answer.changeId) sayWithUndo(t("saved.place", { name, place: next?.name ?? none }), answer.changeId);
    return answer;
  };
  return <PlacePicker what={t("detail.placeOf")} place={ahead ? ahead.place : place} onChoose={choose} onNewPlace={doors.onNewPlace} />;
}

function GoalPanel({ collection: { collectionId, takes }, goal: { progress: { have, places, unknown }, whole, fillable, elsewhere } }: { collection: One; goal: NonNullable<One["goal"]> }) {
  const t = useT("collections.goal");
  const edit = useT("customSets.window")("edit");
  const words = useT("common.game");
  const { integer, share } = useFormat();
  const { asked: { game }, doors } = useScreen();
  const send = useSender(doors.onFill);
  const [fill, off] = useOnce(async () => {
    const answer = await send({ collectionId, game });
    if (answer.ok) sayWithUndo(answer.data.name ? t("filled", { name: answer.data.name.text }) : t("filledMany", { n: answer.data.copies }), answer.changeId!);
    else sayRefused(answer.error);
    return answer;
  }, useBlock());
  const left = places - have;
  const title = t("title", { set: setIn(takes)! });
  const customSetId = takes.kind === "customSet" ? takes.customSet.customSetId : null;
  const page = customSetId ? `/sets/custom/${customSetId}` : takes.kind === "set" && `/sets/${takes.set.setId}`;
  // Below one hundred per cent as long as one card is missing.
  const part = left > 0 ? Math.min(0.99, have / Math.max(1, places)) : 1;
  // A set with cards that nobody knows yet is never called complete.
  const state = left > unknown ? t("left", { n: left }) : unknown > 0 || places === 0 ? t("known") : whole.places > places && game ? t("doneOfGame", { game: words(game) }) : t("done");
  const notes = [state, fillable > 0 && t("fillable", { n: fillable }), elsewhere > 0 && t("elsewhere", { n: elsewhere })].filter(Boolean);
  return (
    <Panel
      title={title}
      action={page && <AppLink href={page} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-my-1 -mr-2.5")}>{t("open")}</AppLink>}
      bodyClassName="@container"
    >
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-2xl font-semibold tabular-nums">{t("of", { have: integer(have), total: integer(places) })}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{share(part)}</span>
      </p>
      <Meter className="mt-3 h-2" ratio={part} color={colorOf(gamesOf(takes))} label={title} />
      <p className={LEFT}>{notes.length > 1 ? `${notes[0]}. ${notes.slice(1).join(" ")}` : notes[0]}</p>
      {unknown > 0 && <p className={`mt-1 ${LABEL}`}>{t("unknown", { n: unknown })}</p>}
      {/* Its place stays, so the cards below do not jump when it comes and goes. */}
      {(customSetId || left > 0) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {customSetId && <EditSet customSetId={customSetId} variant="outline" size="sm"><PencilIcon />{edit}</EditSet>}
          {left > 0 && <Button variant="outline" size="sm" className={cn(fillable === 0 && "invisible")} aria-disabled={off || undefined} onClick={() => void fill()}><PlusIcon />{t("fill", { n: fillable })}</Button>}
        </div>
      )}
    </Panel>
  );
}

function GameSplit({ games }: Pick<One, "games">) {
  const t = useT("collections");
  const words = useT("common.game");
  const { integer } = useFormat();
  const rows = games.map(({ game, copies }) => ({ key: game, label: words(game), color: GAME_COLOR[game], value: copies }));
  return (
    <ChartPanel title={t("detail.byGame")} table={{ head: [t("game"), t("copies")], rows: rows.map(({ label, value }) => [label, integer(value)]) }}>
      <SplitBar parts={rows} label={rows.map(({ label, value }) => `${label} ${integer(value)}`).join(", ")} className="mt-1 mb-3 h-3" />
      <Legend items={rows.map(({ label, color, value }) => ({ label, color, value: integer(value) }))} />
    </ChartPanel>
  );
}

/** Before the collection is known: the facts are always there, and nobody knows yet what is beside them. */
export function OverviewBones() {
  const t = useT("collections");
  const words = useT("common");
  const facts: { label: string; wide?: boolean; children: ReactNode }[] = [
    { label: words("value"), wide: true, children: <span className={AMOUNT}><span className="text-4xl"><WordBone chars={5} /></span><Bone className="h-5 w-13 rounded-full" /></span> },
    { label: t("copies"), children: <><span className="mt-0.5 block text-2xl"><WordBone chars={3} /></span><span className="block text-xs"><WordBone chars={13} /></span></> },
    { label: t("form.takes"), children: <span className="mt-2 block text-sm"><WordBone chars={12} /></span> },
    { label: t("detail.created"), children: <span className="mt-2 block text-sm"><WordBone chars={9} /></span> },
    { label: t("detail.place"), wide: true, children: <Bone className="mt-1 h-7 w-40 max-w-full rounded-lg" /> },
  ];
  return (
    <div className={OVERVIEW}>
      <Panel className="lg:col-span-2" bodyClassName={factsBody(false)}>
        <dl className={FACTS}>
          {facts.map(({ label, wide, children }) => <div key={label} className={wide ? "col-span-2 min-w-0" : undefined}><dt className={LABEL}>{label}</dt><dd>{children}</dd></div>)}
        </dl>
      </Panel>
    </div>
  );
}
