"use client";
import { TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { list } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { gamesOf, type OneGame } from "./limits.ts";
import { allOrSome, GameMarks } from "./marks.tsx";
import { useOnlyGame } from "./only-game.ts";
import type { poolIn } from "./pool-panel.tsx";

const RIGHT = "text-right tabular-nums";
const NAME = "flex items-center gap-2 rounded-md font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";
const Head = ({ cells }: { cells: readonly string[] }) => <TableHeader><TableRow>{cells.map((cell, i) => <TableHead key={cell} className={cn(i > 0 && "text-right")}>{cell}</TableHead>)}</TableRow></TableHeader>;

/** The numbers of the diagram, for who does not see it, and where a box has no room for them. */
export function FlowTables({ numbers: { rows, ...all }, collections }: { numbers: ReturnType<typeof poolIn>; collections: OutputOf<typeof list>["collections"] }) {
  const t = useT("collections");
  const words = useT("common");
  const { integer } = useFormat();
  const numbers = ({ owned, assigned, free }: typeof all) => [owned, assigned, free].map((n, i) => <TableCell key={i} className={RIGHT}>{integer(n)}</TableCell>);
  return (
    <div className="grid items-start gap-(--space-gap) lg:grid-cols-2">
      <Panel title={t("flow.byGame")}>
        <Table>
          <Head cells={[t("game"), t("copies"), t("assigned"), t("free")]} />
          <TableBody>{rows.map((row) => <TableRow key={row.game}><TableCell><OnlyGame game={row.game} /></TableCell>{numbers(row)}</TableRow>)}</TableBody>
          {rows.length > 1 && <TableFooter><TableRow><TableCell>{t("flow.total")}</TableCell>{numbers(all)}</TableRow></TableFooter>}
        </Table>
      </Panel>
      <Panel title={t("flow.byCollection")}>
        <Table>
          <Head cells={[t("flow.collection"), t("copies"), words("value")]} />
          <TableBody>
            {collections.map(({ collectionId, name, takes, copies, value }) => (
              <TableRow key={collectionId}>
                <TableCell className="max-w-36 sm:max-w-64">
                  <AppLink prefetch={false} href={`/collections/${collectionId}`} className={NAME}><GameMarks games={allOrSome(gamesOf(takes))} className="size-3" /><span className="truncate">{name}</span></AppLink>
                </TableCell>
                <TableCell className={RIGHT}>{integer(copies)}</TableCell>
                <TableCell className={RIGHT}>{copies > 0 && <TotalAmount total={value} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}

function OnlyGame({ game }: { game: OneGame }) {
  const words = useT("common.game");
  return <button type="button" {...useOnlyGame(game)} className={NAME}><GameMark game={game} />{words(game)}</button>;
}
