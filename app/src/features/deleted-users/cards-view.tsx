"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Price } from "@/components/app/amount.tsx";
import { Bone } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { SearchField } from "@/components/app/search-field.tsx";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OutputOf } from "@/contracts/core.ts";
import { cards, photo } from "@/contracts/deleted-users.ts";
import { CardCell, CardCellBones } from "@/features/collections/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { addressOf } from "@/lib/address-of.ts";
import { AllPages } from "./all-pages.tsx";
import { Nothing } from "./parts.tsx";
import type { User } from "./user-actions.tsx";

type Card = OutputOf<typeof cards>["items"][number];
const SET = "hidden max-w-60 truncate pr-6 text-muted-foreground lg:table-cell";
const COLLECTIONS = "hidden max-w-48 truncate text-muted-foreground md:table-cell";

export function CardsView({ user: { userId, copies } }: { user: User }) {
  const t = useT("deletedUsers.cards");
  const words = useT("common.action");
  const [typed, type] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  if (copies === 0) return <Nothing title={t("none")} />;
  return (
    <>
      <SearchField value={typed} onChange={type} label={t("search")} className="bg-card sm:max-w-sm" />
      <AllPages
        contract={cards}
        input={{ userId, search, page: 1 }}
        waiting={<Frame><Bones n={8} /></Frame>}
        bones={<Bones n={3} />}
        Row={Whole}
        none={<Nothing title={t("notFound")} text={t("notFoundText")}><Button variant="outline" onClick={() => type("")}>{words("clearSearch")}</Button></Nothing>}
        frame={(rows) => <Frame>{rows}</Frame>}
      >
        {({ items }) => items.map((card) => <CardRow key={card.holdingId} userId={userId} card={card} />)}
      </AllPages>
    </>
  );
}

const Whole = ({ children }: { children: ReactNode }) => <TableRow><TableCell colSpan={5} className="px-3 whitespace-normal">{children}</TableCell></TableRow>;

function Frame({ children }: { children: ReactNode }) {
  const t = useT("deletedUsers.column");
  return (
    <Panel bodyClassName="p-0 sm:px-3">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3">{t("card")}</TableHead>
            <TableHead className="hidden lg:table-cell">{t("set")}</TableHead>
            <TableHead className="hidden md:table-cell">{t("collections")}</TableHead>
            <TableHead className="text-right">{t("copies")}</TableHead>
            <TableHead className="pr-3 text-right">{useT("common")("value")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </Panel>
  );
}

/** Without a link: the page of a card has the copies of who is signed in, and would mix two binders. */
function CardRow({ userId, card: { printing, version, lang, condition, copies, value, collections, photos } }: { userId: string; card: Card }) {
  const t = useT("deletedUsers.cards");
  const { integer } = useFormat();
  const inside = collections.join(", ");
  return (
    <TableRow>
      <TableCell className="w-full pl-3 whitespace-normal sm:min-w-52">
        <CardCell copy={{ printing, lang, condition, version }}>
          {photos.length > 0 && (
            <p className="mt-1.5 flex flex-wrap gap-1.5">
              {photos.map((photoId, i) => (
                <a key={photoId} href={addressOf(photo, { userId, photoId, size: "large" })} target="_blank" rel="noreferrer" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <img src={addressOf(photo, { userId, photoId, size: "small" })} alt={t("photo", { n: integer(i + 1), name: printing.name.text })} className="bone size-12 rounded-md border object-cover" />
                </a>
              ))}
            </p>
          )}
        </CardCell>
      </TableCell>
      <TableCell className={SET}><Name of={printing.set.name} /></TableCell>
      <TableCell className={COLLECTIONS} title={inside || undefined}>{inside}</TableCell>
      <TableCell className="text-right tabular-nums">{integer(copies)}</TableCell>
      <TableCell className="pr-3 text-right"><Price value={value} /></TableCell>
    </TableRow>
  );
}

const Bones = ({ n }: { n: number }) => Array.from({ length: n }, (_, i) => (
  <TableRow key={i} aria-hidden className="hover:bg-transparent">
    <TableCell className="w-full pl-3 sm:min-w-52"><CardCellBones /></TableCell>
    <TableCell className={SET}><Bone className="h-3.5 w-40" /></TableCell>
    <TableCell className={COLLECTIONS}><Bone className="h-3.5 w-24" /></TableCell>
    <TableCell><Bone className="ml-auto h-3.5 w-4" /></TableCell>
    <TableCell className="pr-3"><Bone className="ml-auto h-3.5 w-14" /></TableCell>
  </TableRow>
));
