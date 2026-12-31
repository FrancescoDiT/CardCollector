"use client";
import { CornerDownLeftIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { Waiting } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { byCode } from "@/contracts/catalogue.ts";
import type { add } from "@/contracts/copies.ts";
import { ArrivalKind } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { useGame } from "@/lib/game.ts";
import { readLine } from "@/lib/quick-entry.ts";
import { useTyped } from "@/lib/typed.ts";
import { dayProblem } from "./days.ts";
import { judge, type Card } from "./judge-line.ts";
import { keep, useKept } from "./kept.ts";
import { QuickChoice } from "./quick-choice.tsx";
import { takeLine } from "./quick-lines.ts";
import { QuickBones, QuickPreview } from "./quick-preview.tsx";
import { QuickWaiting } from "./quick-waiting.tsx";
import { examplesFor, useVerdictWords } from "./quick-words.ts";

/** One line for each card. Enter takes the line and empties the field, and `quick-lines.ts` does the rest. */
export function QuickEntry({ onAdd }: { onAdd: Action<typeof add> }) {
  const t = useT("copies.quick");
  const tDay = useT("copies.day");
  const kindLabel = useT("copies.form")("kind", { n: 2 });
  const kindName = useT("common.kind");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { today, settings } = useFrame();
  const game = useGame();
  const { kind, day: pageDay } = useKept();
  const verdictWords = useVerdictWords();
  const [paid, setPaid] = useState<{ of: string; price: string } | null>(null); // `of` is the version and the day of the price that was taken
  const [refused, setRefused] = useState(false);
  // Only to show what the line says. Enter does not wait for it.
  const field = useTyped(byCode, (text) => readLine(text, today).code, () => undefined);
  const line = readLine(field.text, today);
  const cards = field.right ? field.live.data : null;
  const verdict = cards && judge(line, cards, game);
  const day = line.day === today ? null : (line.day ?? pageDay);
  const wrongDay = line.day === null && !line.wrongDay ? dayProblem(pageDay, today) : null;
  const condition = line.condition ?? settings.defaultCondition;
  const isPaid = kind === "purchase" && verdict?.kind === "add" && paid?.of === `${verdict.version.variantId} ${day}`;

  const type = (text: string) => { field.type(text); setRefused(false); };
  const focus = () => input.current?.focus();
  const take = (chosen?: Card) => {
    focus();
    const text = field.text.trim();
    if (!text) return;
    if (wrongDay) return setRefused(true);
    takeLine({ text, read: line, game, kind, day, condition, defaultLang: settings.defaultCardLang, price: isPaid ? { amount: paid!.price, currency: settings.currency } : null }, onAdd, cards, chosen);
    type("");
    setPaid(null);
  };

  return (
    <Panel title={t("title")} description={t("hint")}>
      <div className="flex flex-col gap-4">
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); take(); }}>
          <Input
            ref={input}
            aria-label={t("label")}
            aria-describedby={`${id}-help`}
            aria-invalid={refused || undefined}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={100}
            value={field.text}
            placeholder={examplesFor(game)[0]}
            onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && event.repeat) event.preventDefault(); }}
            className="h-10 min-w-0 font-medium tabular-nums"
          />
          <Button type="submit" aria-disabled={!field.text.trim() || undefined} className="h-10"><CornerDownLeftIcon />{t("add")}</Button>
        </form>
        <div id={`${id}-help`} role="status" className="text-sm empty:hidden">
          {field.text.trim() !== "" && wrongDay ? <p className={refused ? "text-destructive" : "text-muted-foreground"}>{tDay(wrongDay)}</p> : verdict && verdict.kind !== "add" && (
            <p className="text-muted-foreground">{verdictWords(verdict, line, game)}</p>
          )}
        </div>
        {!field.text.trim() ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {t("examples")}
            {examplesFor(game).map((example) => <Button key={example} type="button" variant="outline" size="xs" className="tabular-nums" onClick={() => { type(example); focus(); }}>{example}</Button>)}
          </div>
        ) : verdict?.kind === "add" ? (
          <QuickPreview
            line={line}
            card={verdict.card}
            version={verdict.version}
            condition={condition}
            day={day}
            paid={isPaid}
            onPaid={kind === "purchase" ? (price) => { setPaid(price === null ? null : { of: `${verdict.version.variantId} ${day}`, price }); focus(); } : null}
          />
        ) : verdict?.kind === "choose" ? <QuickChoice verdict={verdict} onChoose={take} /> : line.code !== null && !verdict && !field.live.error && <Waiting><QuickBones /></Waiting>}
        <QuickWaiting onCorrect={(text) => { type(text); focus(); }} onLeft={focus} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-4">
          <span className="text-xs text-muted-foreground">{kindLabel}</span>
          <Segmented wrap label={kindLabel} value={kind} onChange={(value) => keep({ kind: value })} options={ArrivalKind.options.map((value) => ({ value, label: kindName(value) }))} />
        </div>
      </div>
    </Panel>
  );
}
