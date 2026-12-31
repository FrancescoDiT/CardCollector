"use client";
import { Loader2Icon, PencilIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { UNSURE } from "@/lib/calls.ts";
import { QuickChoice } from "./quick-choice.tsx";
import { leaveOut, useWaitingLines, type WaitingLine } from "./quick-lines.ts";
import { useVerdictWords } from "./quick-words.ts";

/** The lines that are on their way, and the ones that wait for the person. `onCorrect` puts one back in the field. */
export function QuickWaiting({ onCorrect, onLeft }: { onCorrect: (text: string) => void; onLeft: () => void }) {
  const t = useT("copies.quick");
  const lines = useWaitingLines();
  if (lines.length === 0) return null;
  return (
    <ul aria-label={t("waiting")} className="divide-y rounded-lg border">
      {lines.map((line) => <Row key={line.id} line={line} onCorrect={onCorrect} onLeft={onLeft} />)}
    </ul>
  );
}

function Row({ line: { id, text, read, game, state }, onCorrect, onLeft }: { line: WaitingLine; onCorrect: (text: string) => void; onLeft: () => void }) {
  const t = useT("copies.quick");
  const again = useT("common.action")("tryAgain");
  const sentence = useSentence();
  const words = useVerdictWords();
  const busy = state.step === "looking" || state.step === "saving";
  // One that may be already saved is only sent again: typed again it would be another change.
  const canCorrect = !busy && !(state.step === "failed" && [...UNSURE, "signedOut"].includes(state.error.code));
  const leave = (then: () => void) => { leaveOut(id); then(); };
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5 text-sm">
      <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 flex-1 font-medium wrap-anywhere tabular-nums">{text}</span>
        {busy && <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2Icon aria-hidden className="size-3.5 animate-spin" />{t(state.step as "looking" | "saving")}</span>}
        {state.step === "failed" && <Button type="button" variant="outline" size="sm" onClick={state.again}>{again}</Button>}
        {canCorrect && <Button type="button" variant="ghost" size="sm" aria-label={t("correctLine", { line: text })} onClick={() => leave(() => onCorrect(text))}><PencilIcon />{t("correct")}</Button>}
        {!busy && <Button type="button" variant="ghost" size="icon-sm" aria-label={t("leaveOut", { line: text })} title={t("leaveOut", { line: text })} onClick={() => leave(onLeft)}><XIcon /></Button>}
      </div>
      {state.step === "failed" && <p role="alert" className="text-destructive">{sentence(state.error)}</p>}
      {state.step === "stopped" && (
        <>
          <p role="alert" className={state.verdict.kind === "wrong" ? "text-destructive" : "text-muted-foreground"}>{words(state.verdict, read, game)}</p>
          {state.verdict.kind === "choose" && <QuickChoice verdict={state.verdict} onChoose={(card) => { onLeft(); state.choose(card); }} />}
        </>
      )}
    </li>
  );
}
