"use client";
import { PackageOpenIcon, PlusIcon, SearchXIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { activeFilters, filtersFrom, type FilterName, type Filters } from "@/contracts/cards.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useScreen, type Totals } from "./screen.ts";

export const NO_FILTERS = filtersFrom({});
/** The same filters without some of them. */
export const cleared = (names: readonly FilterName[]) => Object.fromEntries(names.map((name) => [name, NO_FILTERS[name]]));

/** Why there is nothing to see, with one button for each way out. `done` gets the keyboard, because the buttons go away with their press. */
export function NoCards({ answer: { empty, filters }, done }: { answer: Totals; done: () => void }) {
  const t = useT("cards");
  const words = useT("common");
  const { list: { game } } = useScreen();
  if (!empty) return null;
  if (empty.why === "noCards") {
    return (
      <Notice nothing icon={<PackageOpenIcon />} title={t("empty.title")} text={t("empty.text")}>
        <AppLink href="/cards/add" className={buttonVariants()}><PlusIcon />{words("action.add")}</AppLink>
      </Notice>
    );
  }
  if (empty.why === "noCardsInGame") {
    return (
      <Notice nothing icon={game ? <GameMark game={game} /> : <PackageOpenIcon />} title={t("noneOfGame.title", { game: words(`game.${game ?? "all"}`) })} text={t("noneOfGame.text")}>
        <AllGames done={done} main />
      </Notice>
    );
  }
  return <NoResult empty={empty} filters={filters} done={done} />;
}

function NoResult({ empty: { without, everywhere }, filters, done }: { empty: Extract<Totals["empty"], { why: "filters" }>; filters: Filters; done: () => void }) {
  const t = useT("cards");
  const words = useT("common.action");
  const language = useLanguage();
  const { filter } = useScreen();
  const active = activeFilters(filters);
  const press = (names: readonly FilterName[]) => () => { filter(() => cleared(names)); done(); };
  const games = everywhere > 0 && <AllGames n={everywhere} done={done} />;
  if (active.length === 1 && active[0] === "query") {
    return (
      <Notice icon={<SearchXIcon />} title={t("none.search", { text: filters.query })} text={t("none.searchText")}>
        {games}
        <Button onClick={press(active)}>{words("clearSearch")}</Button>
      </Notice>
    );
  }
  return (
    <Notice icon={<SearchXIcon />} title={t("none.title")} text={t(without.length > 0 ? "none.text" : everywhere > 0 ? "none.game" : "none.many")}>
      {games}
      {without.map(({ filter: name, cards }) => (
        <Button key={name} variant="outline" onClick={press([name])}>
          {t("none.remove", { name: t(`filter.${name}`).toLocaleLowerCase(language) })}
          <span className="text-muted-foreground">{t("saved.gives", { n: cards })}</span>
        </Button>
      ))}
      {(active.length > 1 || without.length === 0) && <Button onClick={press(active)}>{t("clearAll")}</Button>}
    </Notice>
  );
}

function AllGames({ n, main = false, done }: { n?: number; main?: boolean; done: () => void }) {
  const t = useT("cards.saved");
  const words = useT("common.game");
  const router = useRouter();
  const press = () => {
    const address = new URLSearchParams(location.search); // the press has just written the last choices in it
    for (const word of ["game", "page"]) address.delete(word);
    router.push(address.size > 0 ? `/cards?${address}` : "/cards", { scroll: false });
    done();
  };
  return <Button variant={main ? "default" : "outline"} onClick={press}>{words("showAll")}{n !== undefined && <span className="text-muted-foreground">{t("gives", { n })}</span>}</Button>;
}

/** With `nothing` there is not one card to filter, and the page takes its filters away. */
function Notice({ nothing, icon, title, text, children }: { nothing?: boolean; icon: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <Empty data-nothing={nothing} className="min-h-[45vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{children}</EmptyContent>
    </Empty>
  );
}
