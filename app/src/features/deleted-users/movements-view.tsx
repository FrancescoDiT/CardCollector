"use client";
import type { ReactNode } from "react";
import { Amount } from "@/components/app/amount.tsx";
import { Bone, widthOf } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OutputOf } from "@/contracts/core.ts";
import { movements } from "@/contracts/deleted-users.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { AllPages } from "./all-pages.tsx";
import { Nothing } from "./parts.tsx";
import type { User } from "./user-actions.tsx";

export function MovementsView({ user: { userId } }: { user: User }) {
  const t = useT("deletedUsers.movements");
  return (
    <AllPages contract={movements} input={{ userId, page: 1 }} waiting={<Frame><Bones n={8} /></Frame>} bones={<Bones n={3} />} Row={Whole} none={<Nothing title={t("none")} />} frame={(rows) => <Frame>{rows}</Frame>}>
      {({ items }) => items.map((one) => <MovementRow key={one.movementId} movement={one} />)}
    </AllPages>
  );
}

const Whole = ({ children }: { children: ReactNode }) => <TableRow><TableCell colSpan={5} className="px-3 whitespace-normal">{children}</TableCell></TableRow>;
const WIDE = "hidden sm:table-cell";

function Frame({ children }: { children: ReactNode }) {
  const t = useT("deletedUsers.column");
  return (
    <Panel bodyClassName="p-0 sm:px-3">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3">{useT("common")("date")}</TableHead>
            <TableHead>{t("card")}</TableHead>
            <TableHead className={WIDE}>{t("kind")}</TableHead>
            <TableHead className="pr-3 text-right sm:pr-2">{t("copies")}</TableHead>
            <TableHead className={`${WIDE} pr-3 text-right`}>{t("price")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </Panel>
  );
}

function MovementRow({ movement: { day, kind, card, change, price } }: { movement: OutputOf<typeof movements>["items"][number] }) {
  const kinds = useT("common.kind");
  const t = useT("history");
  const { dayMedium, integer } = useFormat();
  return (
    <TableRow>
      <TableCell className="pl-3 align-top text-muted-foreground tabular-nums sm:align-middle">{dayMedium(day)}</TableCell>
      <TableCell className="w-full whitespace-normal">
        <span className="line-clamp-2"><Name of={card} /></span>
        <span className="text-xs text-muted-foreground sm:hidden">{kinds(kind)}</span>
      </TableCell>
      <TableCell className={`${WIDE} text-muted-foreground`}>{kinds(kind)}</TableCell>
      <TableCell className="pr-3 text-right align-top tabular-nums sm:pr-2 sm:align-middle">{change > 0 ? "+" : "−"}{integer(Math.abs(change))}</TableCell>
      <TableCell className={`${WIDE} pr-3 text-right`}>{price && (price.amount === null ? <span className="text-xs text-muted-foreground">{t("noRate")}</span> : <Amount value={price.amount} />)}</TableCell>
    </TableRow>
  );
}

const Bones = ({ n }: { n: number }) => Array.from({ length: n }, (_, i) => (
  <TableRow key={i} aria-hidden className="hover:bg-transparent">
    <TableCell className="pl-3"><Bone className="my-0.75 h-3.5 w-20" /></TableCell>
    <TableCell className="w-full"><Bone className="h-3.5 max-w-56" style={{ width: widthOf(i) }} /></TableCell>
    <TableCell className={WIDE}><Bone className="h-3.5 w-24" /></TableCell>
    <TableCell className="pr-3 sm:pr-2"><Bone className="ml-auto h-3.5 w-6" /></TableCell>
    <TableCell className={`${WIDE} pr-3`}><Bone className="ml-auto h-3.5 w-14" /></TableCell>
  </TableRow>
));
