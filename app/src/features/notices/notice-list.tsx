"use client";
import { UserPlusIcon } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { useDayOf } from "@/components/app/moment.tsx";
import { Name } from "@/components/app/name.tsx";
import { useRelease } from "@/components/cards/use-release.ts";
import { Button } from "@/components/ui/button";
import { PopoverTitle } from "@/components/ui/popover";
import type { OutputOf } from "@/contracts/core.ts";
import { list } from "@/contracts/notices.ts";
import type { notices } from "@/i18n/en/notices.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import type { Scope } from "@/lib/game.ts";
import { useLive } from "@/lib/live.tsx";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { NoticeLine } from "./notice-line.tsx";
import { PriceNotice } from "./price-notice.tsx";
import { ProblemLines } from "./problems.tsx";
import { useReadLines } from "./read-lines.ts";

type News = OutputOf<typeof list>;
type SetNews = News["released"][number];
type Group = Exclude<keyof typeof notices.group, "problems">;

const GROUPS = ["registered", "alerts", "wishes", "released", "coming", "announced", "followed"] as const satisfies readonly Group[];
/** Where all the things of a group are. */
const ALL: Record<Group, string> = {
  registered: "/settings#account",
  alerts: "/wishlist?tab=alerts",
  wishes: "/wishlist",
  released: "/sets?part=released",
  coming: "/sets?part=coming",
  announced: "/sets?part=coming",
  followed: "/sets?part=coming",
};

/** What the bell opens. It is asked for each time that the bell is opened, and stays as it is when only one line is read. */
export function NoticeList({ game, problems, close }: { game: Scope; problems: ComponentProps<typeof ProblemLines>["all"]; close: () => void }) {
  const t = useT("notices");
  const live = useLive(list, { game });
  const read = useReadLines();
  const area = useKeptFocus<HTMLDivElement>();
  const { data, old, error, again } = live;
  // The ones on the screen. With more than fit, the next ones come after these.
  const toRead = data ? GROUPS.flatMap((group) => data[group].filter(({ unread }) => unread).map(({ key }) => key)) : [];
  const [readAll, reading] = useOnce(async () => {
    const answer = await read(toRead);
    if (answer.ok) again();
    else sayRefused(answer.error);
    return answer;
  }, live);
  return (
    <div ref={area} tabIndex={-1} className="outline-none">
      <div className="flex min-h-8 items-center justify-between gap-3 pl-2">
        <PopoverTitle className="font-semibold">{t("title")}</PopoverTitle>
        {toRead.length > 0 && <Button variant="ghost" size="sm" aria-disabled={reading || undefined} onClick={() => void readAll()}>{t("readAll")}</Button>}
      </div>
      {problems.length > 0 && <Section name="problems"><ProblemLines all={problems} onOpen={close} /></Section>}
      {error && <div className="px-2"><Failed code={error.code} again={again} /></div>}
      {data ? <div data-old={old || undefined} className="later"><Groups news={data} close={close} alone={problems.length === 0} /></div> : !error && <Waiting><Bones /></Waiting>}
    </div>
  );
}

function Groups({ news, alone, close }: { news: News; alone: boolean; close: () => void }) {
  const t = useT("notices");
  const { dayLong } = useFormat();
  const shown = GROUPS.filter((group) => news[group].length > 0);
  const { next } = news;
  return (
    <>
      {alone && shown.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">{t("empty")}</p>}
      {shown.map((group) => <Section key={group} name={group} all={{ href: ALL[group], onClick: close }}><ul className="mt-1"><Lines group={group} news={news} close={close} /></ul></Section>)}
      {next?.releasedOn && (
        <div className="mt-2 border-t pt-2">
          <AppLink prefetch={false} href={`/sets/${next.setId}`} onClick={close} className="block rounded-md px-2 py-1.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            {t("next", { name: next.name.text, date: dayLong(next.releasedOn) })}
          </AppLink>
        </div>
      )}
    </>
  );
}

function Section({ name, all, children }: { name: keyof typeof notices.group; all?: { href: string; onClick: () => void }; children: ReactNode }) {
  const t = useT("notices.group");
  const viewAll = useT("common.action")("viewAll");
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-2">
      <div className="flex items-center justify-between gap-3 px-2">
        <h3 id={id} className="text-xs font-medium text-muted-foreground">{t(name)}</h3>
        {all && <AppLink prefetch={false} {...all} aria-describedby={id} className="rounded-sm text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{viewAll}</AppLink>}
      </div>
      {children}
    </section>
  );
}

function Lines({ group, news, close }: { group: Group; news: News; close: () => void }) {
  if (group === "registered") return news.registered.map((account) => <li key={account.name}><AccountLine account={account} onOpen={close} /></li>);
  if (group === "alerts" || group === "wishes") return news[group].map((notice) => <li key={JSON.stringify(notice.key)}><PriceNotice notice={notice} unread={notice.unread} onOpen={close} /></li>);
  return news[group].map((notice) => <li key={notice.set.setId}><SetLine notice={notice} onOpen={close} /></li>);
}

function AccountLine({ account: { key, unread, name, registeredAt }, onOpen }: { account: News["registered"][number]; onOpen: () => void }) {
  const t = useT("notices");
  const { dayLong } = useFormat();
  const dayOf = useDayOf();
  return <NoticeLine noticeKey={key} href={ALL.registered} picture={<UserPlusIcon aria-hidden className="size-4 text-muted-foreground" />} title={name} text={t("registeredOn", { day: dayLong(dayOf(registeredAt)) })} unread={unread} onOpen={onOpen} />;
}

function SetLine({ notice: { key, unread, set }, onOpen }: { notice: SetNews; onOpen: () => void }) {
  const { isOut, when, day } = useRelease(set.releasedOn);
  return <NoticeLine noticeKey={key} href={`/sets/${set.setId}`} picture={<GameMark game={set.game} />} title={<Name of={set.name} />} text={!isOut && day ? `${when} · ${day}` : when} unread={unread} onOpen={onOpen} />;
}

const Bones = () => (
  <div className="mt-2">
    <Bone className="mx-2 my-0.5 h-3 w-32" />
    {Array.from({ length: 4 }, (_, i) => (
      <div key={i} className="mt-1 flex items-center gap-3 px-2 py-1.5">
        <CardBone className="w-9 shrink-0" />
        <span className="min-w-0 flex-1"><Bone className="my-1 h-3.5" style={{ width: widthOf(i) }} /><Bone className="h-3 w-4/5" /></span>
      </div>
    ))}
  </div>
);
