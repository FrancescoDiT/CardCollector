"use client";
import { FolderSearchIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { BackLink } from "@/components/app/back-link.tsx";
import { Page } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { CustomSetWindow } from "@/features/custom-sets/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { Around, type Doors } from "./screen.ts";
import { useView } from "./use-view.ts";

/** The page of a collection. `head` has what it is and how far it is, `children` are its cards. */
export function CollectionScreen({ collectionId, doors, head, children }: { collectionId: string; doors: Doors; head: ReactNode; children: ReactNode }) {
  const t = useT("collections");
  const view = useView();
  const [adding, setAdding] = useState(false);
  const [decided, setDecided] = useState(0);
  const [edited, setEdited] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const editSet = (customSetId: string) => { setEdited(customSetId); setEditing(true); };
  const showRef = useRef<((holdingIds: string[]) => Promise<void>) | null>(null);
  return (
    <Around value={{ ...view, collectionId, doors, adding, setAdding, editSet, showRef, decided, decideAgain: () => setDecided((n) => n + 1) }}>
      <Page>
        <BackLink href="/collections">{t("back")}</BackLink>
        {head}
        {children}
        <PricesNote />
      </Page>
      {edited && <CustomSetWindow open={editing} onOpenChange={setEditing} from={{ kind: "customSet", customSetId: edited }} doors={doors.setDoors} />}
    </Around>
  );
}

/** For an address that is of nobody, or of another person: the two look the same. */
export function LostCollection() {
  const t = useT("collections.lost");
  return (
    <Empty className="min-h-[60vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><FolderSearchIcon /></EmptyMedia>
        <EmptyTitle><h1>{t("title")}</h1></EmptyTitle>
        <EmptyDescription>{t("text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AppLink href="/collections" className={buttonVariants()}>{t("go")}</AppLink></EmptyContent>
    </Empty>
  );
}
