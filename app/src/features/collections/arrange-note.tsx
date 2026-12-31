"use client";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import type { binder } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { EditSet } from "./edit-set.tsx";
import { useScreen, type One } from "./screen.ts";

/** Under the pages: how the cards can be moved, or why they cannot. Null when there is nothing to say, and then the binder says how its pages turn. */
export function ArrangeNote({ collection: { goal, takes, games }, answer: { order, movable, arranged }, turns }: { collection: One; answer: OutputOf<typeof binder>; turns: boolean }) {
  const t = useT("collections.arrange");
  const all = useT("common.game")("showAll");
  const { view, change } = useScreen();
  const { choose } = useGameChoice();
  const custom = takes.kind === "customSet";
  if (goal && view.missing) {
    return (
      <>
        {t(custom ? "set" : "numbers")}
        {takes.kind === "customSet" && <EditSet customSetId={takes.customSet.customSetId} variant="link" size="xs">{t("setOrder")}</EditSet>}
        {!custom && games.some(({ copies }) => copies > 0) && <Button variant="link" size="xs" onClick={() => change({ order: null, search: "", missing: false })}>{t("byHand")}</Button>}
      </>
    );
  }
  if (order !== "hand" || view.search.trim()) return null;
  return (
    <>
      {movable ? (
        <>
          {/* One over the other, so the button beside them does not move away while it is pressed. */}
          <span className="grid *:col-start-1 *:row-start-1 pointer-coarse:hidden">
            <span className="group-has-focus-visible/binder:invisible">{t("drag")}{turns && ` ${t("dragTurn")}`}</span>
            <span className="invisible group-has-focus-visible/binder:visible">{t("keys")}</span>
          </span>
          <span className="hidden pointer-coarse:inline">{t("touch")}</span>
        </>
      ) : <>{t("onlyGame")}<Button variant="link" size="xs" onClick={() => choose(null)}>{all}</Button></>}
      {arranged && <BackToArrival />}
    </>
  );
}

function BackToArrival() {
  const t = useT("collections.arrange");
  const { collectionId, doors, decideAgain } = useScreen();
  const send = useSender(doors.onBackToArrival);
  const [goBack, off] = useOnce(async () => {
    const answer = await send({ collectionId });
    if (!answer.ok) sayRefused(answer.error);
    else {
      decideAgain();
      if (answer.changeId) sayWithUndo(t("resetDone"), answer.changeId, decideAgain);
    }
    return answer;
  }, useBlock());
  return <Button variant="link" size="xs" aria-disabled={off || undefined} onClick={() => void goBack()}>{t("reset")}</Button>;
}
