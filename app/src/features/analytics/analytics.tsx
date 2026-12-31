import "server-only";
import type { ComponentProps } from "react";
import { Later } from "@/components/app/later.tsx";
import { Page } from "@/components/app/panel.tsx";
import type { Reading, Result } from "@/contracts/core.ts";
import type { Scope } from "@/lib/game.ts";
import * as analytics from "@/server/analytics/analytics.ts";
import { settingsNow } from "@/server/look.ts";
import { pageData } from "@/server/next.ts";
import type { Viewer } from "@/server/session.ts";
import { AddedPanel, AddedPanelBones } from "./added-panel.tsx";
import type { Chosen } from "./choices.ts";
import { ContentBones } from "./content-bones.tsx";
import { DatesBone, TwoDates } from "./period-control.tsx";
import { Heading } from "./heading.tsx";
import { Headline } from "./headline.tsx";
import { KindsPanel, KindsPanelBones } from "./kinds-panel.tsx";
import { Layout } from "./layout.tsx";
import { MixPanel, MixPanelBones } from "./mix-panel.tsx";
import { MoversPanel, MoversPanelBones } from "./movers-panel.tsx";
import { NoCards, NoneInPeriod, NoneOnTheDay } from "./nothing.tsx";
import { OneDay } from "./one-day.tsx";
import { SpentPanel, SpentPanelBones } from "./spent-panel.tsx";
import { TopPanel, TopPanelBones } from "./top-panel.tsx";
import { ValuePanel, ValuePanelBones } from "./value-panel.tsx";

type Question = { game: Scope; period: NonNullable<Chosen> };

/** The eight answers, asked for together. The first one says which of the others have a place in the page, and they do not wait for it. */
function read(game: Scope, chosen: Chosen) {
  const question = settingsNow().then(({ defaultRange }): Question => ({ game, period: chosen ?? { days: defaultRange } }));
  const ask = <Op extends Reading>(reading: (viewer: Viewer, input: Question) => Promise<Result<Op>>) => {
    const answer = question.then((input) => pageData((viewer) => reading(viewer, input)));
    answer.catch(() => undefined); // the block that shows it says that it failed, and some are in no block
    return answer;
  };
  return {
    headline: ask(analytics.headline), value: ask(analytics.value), added: ask(analytics.added), kinds: ask(analytics.kinds),
    movers: ask(analytics.movers), spent: ask(analytics.spent), mix: ask(analytics.mix), top: ask(analytics.top),
  };
}
type Answers = ReturnType<typeof read>;

export function Analytics({ game, chosen }: { game: Scope; chosen: Chosen }) {
  const answers = read(game, chosen);
  return (
    <Page>
      <Heading game={game} dates={<Later block={Dates(answers)} fallback={<DatesBone />} />} />
      <Later block={Content({ game, answers })} fallback={<ContentBones game={game} />} />
    </Page>
  );
}

const Dates = async ({ headline }: Answers) => <TwoDates period={(await headline).period} />;

/** A block that is as tall as the one beside it. */
const Side = (props: ComponentProps<typeof Later>) => <Later {...props} className="grid grid-cols-1 [&>.waiting]:grid [&>.waiting]:grid-cols-1" />;

async function Content({ game, answers }: { game: Scope; answers: Answers }) {
  const head = await answers.headline;
  const { period, copies, start, added, removed, now, copiesOfOtherGames, hasPrices } = head;
  if (copies + (start?.copies ?? 0) + added + removed === 0) return now.copies === 0 ? <NoCards game={game} others={copiesOfOtherGames > 0} /> : <NoneInPeriod />;
  return (
    <Layout
      to={period.to === period.today ? null : period.to}
      blocks={{
        headline: <Headline head={head} />,
        oneDay: start === null && <OneDay period={period} />,
        value: <Later block={answers.value.then((data) => <ValuePanel {...data} game={game} hasPrices={hasPrices} />)} fallback={<ValuePanelBones />} />,
        added: <Side block={answers.added.then((data) => <AddedPanel {...data} />)} fallback={<AddedPanelBones />} />,
        kinds: <Side block={answers.kinds.then((data) => <KindsPanel {...data} />)} fallback={<KindsPanelBones />} />,
        movers: hasPrices && <Later block={answers.movers.then((data) => <MoversPanel {...data} period={period} />)} fallback={<MoversPanelBones />} />,
        none: copies === 0 && <NoneOnTheDay />,
        spent: <Side block={answers.spent.then((data) => <SpentPanel {...data} game={game} now={period.to === period.today} />)} fallback={<SpentPanelBones game={game} />} />,
        mix: <Side block={answers.mix.then((answer) => <MixPanel answer={answer} scope={game} />)} fallback={<MixPanelBones game={game} />} />,
        // Without prices the headline has said so already.
        top: head.value.priced > 0 && <Later block={answers.top.then((data) => <TopPanel {...data} game={game} />)} fallback={<TopPanelBones />} />,
      }}
    />
  );
}
