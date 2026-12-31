import "server-only";
import { cache } from "react";
import { Later } from "@/components/app/later.tsx";
import type { leaveOut, putBack } from "@/contracts/trades.ts";
import type { Action } from "@/lib/calls.ts";
import type { Scope } from "@/lib/game.ts";
import { pageData } from "@/server/next.ts";
import * as trades from "@/server/trades/trades.ts";
import type { Lang } from "./choices.ts";
import { CopyTools } from "./copy-tools.tsx";
import { DuplicateList, ListBones } from "./duplicate-list.tsx";
import { LeftOutList } from "./left-out-list.tsx";
import { NoCards, NoDuplicates, SummaryPanel } from "./trades-screen.tsx";

type Asked = { game: Scope; lang: Lang };
type Doors = { onLeaveOut: Action<typeof leaveOut>; onPutBack: Action<typeof putBack> };

/** A language can go away from the duplicates while it is the chosen one, for example with one more copy to keep. Then it is all of them. */
const summaryOf = cache(async (game: Scope, lang: Lang) => {
  const ask = (of: Lang) => pageData((viewer) => trades.summary(viewer, { game, lang: of }));
  const summary = await ask(lang);
  return lang === null || summary.languages.includes(lang) ? { summary, lang } : { summary: await ask(null), lang: null };
});

export async function Tools({ game, lang: asked }: Asked) {
  const { summary: { owns, versions }, lang } = await summaryOf(game, asked);
  return owns.here && <CopyTools game={game} lang={lang} empty={versions === 0} />;
}

export async function Duplicates({ game, lang: asked, onLeaveOut, onPutBack }: Asked & Doors) {
  const { summary, lang } = await summaryOf(game, asked);
  const { owns, versions, leftOut } = summary;
  if (!owns.here) return <NoCards game={game} elsewhere={owns.anywhere} />;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <SummaryPanel summary={summary} lang={lang} />
      {versions > 0 ? <Later key="list" block={List({ game, lang, onLeaveOut })} fallback={<ListBones />} /> : <NoDuplicates allOut={leftOut > 0} />}
      {leftOut > 0 && <Later key="out" block={Out({ game, onPutBack })} fallback={null} />}
    </div>
  );
}

async function List({ game, lang, onLeaveOut }: Asked & Pick<Doors, "onLeaveOut">) {
  const input = { game, lang, page: 1 };
  return <DuplicateList key={`${game} ${lang}`} input={input} first={await pageData((viewer) => trades.list(viewer, input))} onLeaveOut={onLeaveOut} />;
}

async function Out({ game, onPutBack }: { game: Scope } & Pick<Doors, "onPutBack">) {
  const input = { game, page: 1 };
  return <LeftOutList key={game} input={input} first={await pageData((viewer) => trades.leftOut(viewer, input))} onPutBack={onPutBack} />;
}
