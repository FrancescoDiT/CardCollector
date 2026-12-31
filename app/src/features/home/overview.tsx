import "server-only";
import type { ComponentProps } from "react";
import { Later } from "@/components/app/later.tsx";
import { Page } from "@/components/app/panel.tsx";
import type { Days } from "@/components/charts/range-picker.tsx";
import type { Scope } from "@/lib/game.ts";
import { profile } from "@/server/accounts/accounts.ts";
import { settingsNow } from "@/server/look.ts";
import { pageData } from "@/server/next.ts";
import * as overview from "@/server/overview/overview.ts";
import { BinderPage, BinderPageBones } from "./binder-page.tsx";
import { CollectionsBones, CollectionsList } from "./collections-list.tsx";
import { FirstSteps } from "./first-steps.tsx";
import { Completion, CompletionBones, Rarities, RaritiesBones } from "./game-details.tsx";
import { GamesRow } from "./games-row.tsx";
import { Heading } from "./heading.tsx";
import { LastAdded, LastAddedBones } from "./last-added.tsx";
import { Layout } from "./layout.tsx";
import { NoneOfGame } from "./none-of-game.tsx";
import { Releases, ReleasesBones } from "./releases.tsx";
import { ValueBlock, ValueBones } from "./value-block.tsx";
import { WorthALook } from "./worth-a-look.tsx";

type Asked = { game: Scope };
type OneGame = { game: NonNullable<Scope> };

/** A block that is as tall as the one beside it. */
const Side = (props: ComponentProps<typeof Later>) => <Later {...props} className="grid grid-cols-1 [&>.waiting]:grid [&>.waiting]:grid-cols-1" />;

/**
 * The first page: the binder at a glance, or what to do first when there is none. `days` is null for the period of the settings. The lines worth a look are waited
 * for, because their panel is there only with one, and the page would move under the pointer.
 */
export async function Overview({ game, days }: Asked & { days: Days | null }) {
  const look = Look({ game });
  const [{ home, defaultRange }, { copies, cards, copiesOfOtherGames }] = await Promise.all([settingsNow(), pageData((viewer) => overview.binder(viewer, { game })), look.catch(() => null)]);
  const worthALook = <Later className="empty:hidden" block={look} fallback={null} />;
  const releases = (wide: boolean) => <Side block={Expansions({ game, wide })} fallback={<ReleasesBones wide={wide} />} />;
  if (copies === 0) {
    if (game && copiesOfOtherGames > 0) return <Page><Heading game={game} binder={{ copies, cards }} /><NoneOfGame game={game} /></Page>;
    const { empty } = await pageData((viewer) => profile(viewer, {}));
    return <FirstSteps empty={empty}>{releases(true)}{worthALook}</FirstSteps>;
  }
  return (
    <Layout
      game={game}
      first={home}
      blocks={{
        heading: <Heading game={game} binder={{ copies, cards }} />,
        value: <Side block={Value({ game, days: days ?? defaultRange })} fallback={<ValueBones />} />,
        topCards: home === "binder" && <Side block={TopCards({ game })} fallback={<BinderPageBones />} />,
        worthALook,
        games: !game && <Later block={Games()} fallback={<GamesRow />} />,
        completion: game && <Side block={Nearest({ game })} fallback={<CompletionBones />} />,
        rarities: game && <Side block={ByRarity({ game })} fallback={<RaritiesBones />} />,
        lastAdded: <Later block={Recent({ game })} fallback={<LastAddedBones />} />,
        collections: <Side block={Collections({ game })} fallback={<CollectionsBones />} />,
        releases,
      }}
    />
  );
}

async function Look({ game }: Asked) {
  const { alerts, wishes } = await pageData((viewer) => overview.lookAt(viewer, { game }));
  return alerts.length + wishes.length > 0 && <WorthALook notices={[...alerts, ...wishes]} />;
}
async function Value(input: Asked & { days: Days }) {
  return <ValueBlock drawn={{ input, data: await pageData((viewer) => overview.value(viewer, input)) }} />;
}
const TopCards = async (input: Asked) => <BinderPage {...await pageData((viewer) => overview.topCards(viewer, input))} />;
const Games = async () => <GamesRow {...await pageData((viewer) => overview.games(viewer, {}))} />;
const Nearest = async (input: OneGame) => <Completion {...await pageData((viewer) => overview.completion(viewer, input))} />;
const ByRarity = async (input: OneGame) => <Rarities {...input} {...await pageData((viewer) => overview.rarities(viewer, input))} />;
const Recent = async (input: Asked) => <LastAdded {...await pageData((viewer) => overview.lastAdded(viewer, input))} />;
const Collections = async (input: Asked) => <CollectionsList {...await pageData((viewer) => overview.collections(viewer, input))} />;
const Expansions = async ({ game, wide }: Asked & { wide: boolean }) => <Releases wide={wide} {...await pageData((viewer) => overview.releases(viewer, { game }))} />;
