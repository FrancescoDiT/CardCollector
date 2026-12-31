"use client";
// The releases in the calendar of the person: as an address that the calendar reads by itself, or as a file.
import { CalendarPlusIcon, CopyIcon, DownloadIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { WordsBone } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Question, Window } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import type { OutputOf } from "@/contracts/core.ts";
import { calendar, calendarFeed, downloadCalendar, type createCalendar, type removeCalendar, type replaceCalendar } from "@/contracts/notices.ts";
import { Game } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { Around, useBlock, useOnce } from "@/lib/block.tsx";
import { addressOf, saveFile, useSender, type Action } from "@/lib/calls.ts";
import { copyText } from "@/lib/copy-text.ts";
import { useGame } from "@/lib/game.ts";
import { useLive } from "@/lib/live.tsx";

export type CalendarDoors = { onCreate: Action<typeof createCalendar>; onReplace: Action<typeof replaceCalendar>; onRemove: Action<typeof removeCalendar> };
type OneGame = z.output<typeof Game>;
type Calendar = OutputOf<typeof calendar>;

export function CalendarButton({ doors }: { doors: CalendarDoors }) {
  const t = useT("sets.calendar");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="bg-card dark:bg-card" aria-haspopup="dialog" onClick={() => setOpen(true)}><CalendarPlusIcon />{t("open")}</Button>
      <Window open={open} onOpenChange={setOpen} title={t("title")} description={t("text")} onlyAsks className="sm:max-w-md"><Content doors={doors} /></Window>
    </>
  );
}

function Content({ doors }: { doors: CalendarDoors }) {
  const live = useLive(calendar, {});
  const scope = useGame();
  const [games, setGames] = useState<readonly OneGame[]>(scope ? [scope] : Game.options);
  const { data, error, again } = live;
  if (error && !data) return <Failed code={error.code} again={again} />;
  return (
    <Around value={live}>
      <div className="grid min-w-0 gap-5">
        <Games chosen={games} inside={data?.games ?? null} onChange={setGames} />
        <Address code={data ? data.code : undefined} games={games} doors={doors} again={again} />
        <Download games={games} />
      </div>
    </Around>
  );
}

function Games({ chosen, inside, onChange }: { chosen: readonly OneGame[]; inside: Calendar["games"] | null; onChange: (games: readonly OneGame[]) => void }) {
  const t = useT("sets.calendar");
  const words = useT("common.game");
  const { integer } = useFormat();
  const id = useId();
  const sum = (what: "sets" | "coming") => (inside ?? []).filter(({ game }) => chosen.includes(game)).reduce((n, one) => n + one[what], 0);
  return (
    <fieldset>
      <legend className="mb-2.5 text-xs font-medium text-muted-foreground">{t("games")}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        {Game.options.map((game) => (
          <label key={game} id={`${id}-${game}`} className="flex items-center gap-2 text-sm">
            <Checkbox aria-labelledby={`${id}-${game}`} checked={chosen.includes(game)} onCheckedChange={(on) => onChange(Game.options.filter((one) => (one === game ? on : chosen.includes(one))))} />
            <GameMark game={game} className="size-3.5" />
            {words(game)}
          </label>
        ))}
      </div>
      <p aria-live="polite" className="mt-2.5 text-xs text-muted-foreground">
        {chosen.length === 0 ? t("none") : inside ? t("inside", { n: sum("sets"), coming: integer(sum("coming")) }) : <WordsBone text={t("inside", { n: 100, coming: "10" })} />}
      </p>
    </fieldset>
  );
}

/** `code` is null when the person has no address, and undefined as long as nobody knows it. */
function Address({ code, games, doors: { onCreate, onReplace, onRemove }, again }: { code: string | null | undefined; games: readonly OneGame[]; doors: CalendarDoors; again: () => void }) {
  const t = useT("sets.calendar");
  const failed = useT("common.copy")("failed");
  const lang = useLanguage();
  const id = useId();
  const sendCreate = useSender(onCreate);
  const sendReplace = useSender(onReplace);
  const sendRemove = useSender(onRemove);
  const [asked, ask] = useState<"replace" | "remove" | null>(null);
  const [create, creating] = useOnce(async () => {
    const answer = await sendCreate({});
    if (answer.ok) again();
    else sayRefused(answer.error);
    return answer;
  }, useBlock());
  const after = <Answer extends { ok: boolean }>(answer: Answer, said: "replaced" | "removed") => {
    if (answer.ok) {
      toast.success(t(said));
      again();
    }
    return answer;
  };
  if (code === undefined) return <Waiting><p className="text-xs"><WordsBone text={t("addressText")} /></p></Waiting>;
  const none = games.length === 0;
  // This is only drawn in an open window, so the browser is always there. The address starts as the one that is open, whatever name the server has.
  const address = code === null || none ? "" : `${location.origin}${addressOf(calendarFeed, { code, games: games.join(","), lang })}`;
  const copy = async () => {
    if (await copyText(address)) toast.success(t("copied"));
    else toast.error(failed);
  };
  return (
    <section aria-labelledby={`${id}-title`} className="grid min-w-0 gap-2 text-xs text-muted-foreground">
      <h3 id={`${id}-title`} className="font-medium">{t("address")}</h3>
      {code === null ? (
        <>
          <p>{t("addressText")}</p>
          <Button className="justify-self-start" aria-disabled={creating || undefined} onClick={() => void create()}>{t("create")}</Button>
        </>
      ) : (
        <>
          <InputGroup className="text-foreground">
            <InputGroupInput aria-labelledby={`${id}-title`} readOnly value={address} disabled={none} onFocus={(event) => event.target.select()} />
            <InputGroupAddon align="inline-end"><InputGroupButton disabled={none} onClick={() => void copy()}><CopyIcon />{t("copy")}</InputGroupButton></InputGroupAddon>
          </InputGroup>
          <p>{t("addressHint")}</p>
          <p>{t("apple")}</p>
          <p>{t("google")}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="text-foreground" onClick={() => ask("replace")}>{t("replace")}</Button>
            <Button variant="outline" size="sm" className="text-foreground" onClick={() => ask("remove")}>{t("remove")}</Button>
          </div>
        </>
      )}
      <Question
        open={asked === "replace"}
        onOpenChange={() => ask(null)}
        title={t("replaceTitle")}
        text={t("replaceText")}
        yes={t("replaceYes")}
        onYes={async () => after(await sendReplace({}), "replaced")}
        destructive
      />
      <Question
        open={asked === "remove"}
        onOpenChange={() => ask(null)}
        title={t("removeTitle")}
        text={t("removeText")}
        yes={t("removeYes")}
        onYes={async () => after(await sendRemove({}), "removed")}
        destructive
      />
    </section>
  );
}

function Download({ games }: { games: readonly OneGame[] }) {
  const t = useT("sets.calendar");
  const lang = useLanguage();
  const [save, saving] = useOnce(async () => {
    const answer = await saveFile(downloadCalendar, { games: games.join(","), lang });
    if (!answer.ok) sayRefused(answer.error);
  });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
      <Button variant="outline" disabled={games.length === 0} aria-disabled={saving || undefined} onClick={() => void save()}><DownloadIcon />{t("download")}</Button>
      <p className="min-w-40 flex-1 text-xs text-muted-foreground">{t("downloadHint")}</p>
    </div>
  );
}
